import { cookieNames, deleteCookie } from "./cookies.js";
import { createDelivery } from "./delivery.js";
import { installGuard, type Guard } from "./guard.js";
import { CONSENT_CATEGORIES, DAY, DEFAULT_KEY, DEFAULT_MAX_AGE_DAYS, createStore, isAllowed, pairOf, parseRecord, resolveStorage } from "./record.js";
import { Registry, fromDeclaration, kindsOf, type Classification } from "./registry.js";
import { createResources } from "./resources.js";
import { sha256 } from "./sha256.js";
import type { Category, Choices, Consent, ConsentCategory, ConsentOptions, ConsentRecord, ConsentState, Entry, Kind } from "./types.js";

const isConsentCategory = (c: Category): c is ConsentCategory => (CONSENT_CATEGORIES as Category[]).includes(c);

const STORAGES = ["local", "session"] as const;

/** A site callback must never break the page. */
function safe<T>(fn: ((arg: T) => void) | undefined, arg: T): void {
  try {
    fn?.(arg);
  } catch (error) {
    console.error("[cookie-consent] a callback threw:", error);
  }
}

/** A random UUID, also on pages served without HTTPS. */
function randomId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  // randomUUID needs a secure context.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Creates the consent engine, without any interface. Most sites want `createCookieConsent`, which adds the banner.
 *
 * Nothing happens before `start()`, nor on a server.
 */
export function createConsent(options: ConsentOptions = {}): Consent {
  const {
    storage = "local",
    storageKey = DEFAULT_KEY,
    maxAgeDays = DEFAULT_MAX_AGE_DAYS,
    revision = 1,
    mode = "enforce",
    autoBlock = true,
    now = Date.now,
  } = options;
  const enforce = mode !== "observe";
  const registry = new Registry(options.registry ?? [], storageKey, maxAgeDays);
  const store = createStore(resolveStorage(storage, storageKey, maxAgeDays));
  const delivery = createDelivery(storageKey, options.endpoint);
  const observed = new Map<string, { name: string; kind: Kind }>();
  const found = new Map<string, { name: string; classification: Classification }>();
  const subscribers = new Set<(state: ConsentState) => void>();
  const waiting = new Set<{ category: Category; vendor?: string; fn: () => void }>();
  /** `kind|name` of the storage entries this page did not write. */
  const kept = new Set<string>();

  let record: ConsentRecord | null = null;
  let opened = false;
  let started = false;
  let guard: Guard | undefined;
  let undo: (() => void)[] = [];
  let publishing = false;
  let batching = false;
  let dirty = false;
  let serialized = "";
  let state: ConsentState;
  let notice: (() => { lang: string; text: string }) | undefined;

  /** The record, unless it expired since it was read. */
  const current = () => (record && now() - record.at <= maxAgeDays * DAY ? record : null);
  const allowed = (c: Classification) => isAllowed(c, current());

  const resources = createResources({
    byHost: (host) => registry.byHost(host),
    allowed: (c) => !enforce || allowed(c),
    found(name, classification) {
      const key = `${pairOf(classification.category, classification.vendor)}:${name}`;
      if (found.has(key)) return;
      found.set(key, { name, classification });
      publish();
    },
  });

  function entry(name: string, kind: Entry["kind"], c: Classification, seen: boolean): Entry {
    return Object.freeze({
      ...c,
      name,
      kind,
      observed: seen,
      blocked: enforce && !allowed(c),
    });
  }

  function entries(): Entry[] {
    const list = new Map<string, Entry>();
    const ownKinds: Kind[] = storage === "cookie" ? ["cookie"] : storage === "local" ? ["local"] : [];
    for (const d of [registry.own, ...registry.declarations]) {
      for (const kind of d === registry.own ? ownKinds : kindsOf(d)) {
        const key = `${kind}|${d.name}`;
        if (!list.has(key)) list.set(key, entry(d.name, kind, fromDeclaration(d), observed.has(key)));
      }
    }
    for (const [key, { name, kind }] of observed) list.set(key, entry(name, kind, registry.classify(name, kind), true));
    for (const [key, { name, classification }] of found) list.set(key, entry(name, "resource", classification, true));
    return Array.from(list.values());
  }

  /** `category:vendor` pairs the visitor has to be asked about. */
  function required(list: readonly Entry[]): Map<string, ConsentCategory> {
    const pairs = new Map<string, ConsentCategory>();
    for (const e of list) {
      if (!e.exempt && isConsentCategory(e.category)) pairs.set(pairOf(e.category, e.vendor), e.category);
    }
    return pairs;
  }

  function snapshot(): ConsentState {
    const list = entries();
    const r = current();
    const needsPrompt =
      started &&
      Array.from(required(list)).some(([pair, category]) => !r || (!r.covered.includes(pair) && r.choices[category] !== false));
    return Object.freeze({
      status: r ? "decided" : "undecided",
      choices: Object.freeze({ ...r?.choices }),
      entries: Object.freeze(list),
      needsPrompt,
      open: opened,
    });
  }

  function update(): boolean {
    const next = snapshot();
    const text = JSON.stringify(next);
    if (text === serialized) return false;
    serialized = text;
    state = next;
    return true;
  }

  function publish(): void {
    if (batching) return;
    if (publishing) {
      dirty = true;
      return;
    }
    publishing = true;
    // Bounded, so that a callback that keeps changing consent cannot spin for ever.
    let rounds = 0;
    try {
      do {
        dirty = false;
        if (update()) {
          for (const fn of Array.from(subscribers)) safe(fn, state);
          safe(options.onChange, state);
        }
        if (started) {
          resources.release();
          for (const w of Array.from(waiting)) {
            if (api.allows(w.category, w.vendor) && waiting.delete(w)) safe(w.fn, undefined);
          }
        }
      } while (dirty && ++rounds < 5);
    } finally {
      publishing = false;
    }
    update();
  }

  /** Notes a name. Returns how it is classified. */
  function see(name: string, kind: Kind): Classification {
    const c = registry.classify(name, kind);
    const key = `${kind}|${name}`;
    // The entry of the module is always listed: seeing it is not news.
    if (observed.has(key) || registry.isOwn(name)) return c;
    observed.set(key, { name, kind });
    if (c.source === "unknown") {
      console.warn(
        `[cookie-consent] unknown ${kind} entry "${name}" ` +
          `${!enforce ? "found" : kept.has(key) ? "was kept, but new writes are refused" : "was refused"}. ` +
          `Declare it in \`registry\`: { name: "${name}", kind: "${kind}", category: "..." }.`,
      );
    }
    safe(options.onDiscover, entry(name, kind, c, true));
    publish();
    return c;
  }

  /** Whether a category that was accepted no longer is. */
  const revokes = (previous: ConsentRecord | null, next: ConsentRecord | null) =>
    !!next && CONSENT_CATEGORIES.some((c) => previous?.choices[c] && !next.choices[c]);

  /**
   * Notes the storage entries that are there before this page can have written them, such as a saved game.
   * Deleting one nobody identified would lose data for good, so those are only protected from new writes.
   */
  function keepExisting(): void {
    for (const kind of STORAGES) {
      try {
        for (const name of Object.keys(window[`${kind}Storage`])) kept.add(`${kind}|${name}`);
      } catch {
        /* storage forbidden */
      }
    }
  }

  /** What the record says of the text shown. A text that cannot be read must not lose the choice. */
  function shown(): Pick<ConsentRecord, "notice"> {
    try {
      if (!notice) return {};
      const { lang, text } = notice();
      return { notice: { lang, hash: sha256(text) } };
    } catch (error) {
      console.error("[cookie-consent] the text shown could not be recorded:", error);
      return {};
    }
  }

  /** Reads the stored choice again, finds what already exists and removes what is refused. */
  function scan(): void {
    if (!started) return;
    const next = parseRecord(store.get(), now(), maxAgeDays, revision);
    const revoked = revokes(record, next);
    record = next;
    // One notification for the whole scan.
    batching = true;
    try {
      for (const name of cookieNames(document.cookie)) {
        const c = see(name, "cookie");
        if (enforce && !allowed(c)) deleteCookie(name, guard!.writeCookie, location.hostname, location.pathname);
      }
    } catch {
      /* cookies forbidden, as in a sandboxed frame */
    }
    for (const kind of STORAGES) {
      try {
        const area = window[`${kind}Storage`];
        for (const name of Object.keys(area)) {
          const c = see(name, kind);
          const spared = c.source === "unknown" && kept.has(`${kind}|${name}`);
          if (enforce && !allowed(c) && !spared) area.removeItem(name);
        }
      } catch {
        /* storage forbidden */
      }
    }
    batching = false;
    publish();
    if (revoked) reloadIfAsked();
  }

  /** Code already running cannot be unloaded: only a reload stops it. */
  function reloadIfAsked(): void {
    if (options.reloadOnWithdraw) location.reload();
  }

  /**
   * Records a choice.
   *
   * @param answer - The answer for a category, from the previous one and whether the visitor was asked about it here.
   *   `undefined` when there is none: the previous answer stays, for the vendors it was given for.
   * @param extra - Categories to record even if nothing on this page uses them.
   */
  function choose(answer: (category: ConsentCategory, previous: boolean | undefined, asked: boolean) => boolean | undefined, extra: Choices = {}): void {
    const pairs = required(entries());
    const onPage = new Set(pairs.values());
    const previous = current();
    const choices: Choices = {};
    for (const category of CONSENT_CATEGORIES) {
      const before = previous?.choices[category];
      const asked = onPage.has(category);
      const given = answer(category, before, asked);
      if (asked || before !== undefined || extra[category] !== undefined) choices[category] = given ?? before ?? false;
      // An earlier "yes" says nothing about a vendor that joined since.
      if (given === undefined && before) for (const [pair, c] of pairs) if (c === category) pairs.delete(pair);
    }
    // Pages differ: what was accepted on another one still holds while its category stays accepted.
    const kept = (previous?.covered ?? []).filter((pair) =>
      CONSENT_CATEGORIES.some((c) => pair.startsWith(`${c}:`) && previous!.choices[c] && choices[c]),
    );
    const covered = [...new Set([...pairs.keys(), ...kept])].sort();
    opened = false;
    const same =
      previous &&
      JSON.stringify(previous.covered) === JSON.stringify(covered) &&
      CONSENT_CATEGORIES.every((c) => previous.choices[c] === choices[c]);
    if (same) return publish();

    const next: ConsentRecord = {
      v: 1,
      at: now(),
      choices,
      covered,
      ...(revision !== 1 && { revision }),
      // Nobody needs a proof when the choice never leaves the device.
      ...((options.onConsent || options.endpoint) && { id: randomId(), ...shown() }),
    };
    const revoked = revokes(previous, next);
    store.set(JSON.stringify(next));
    record = next;
    void delivery.send(next);
    safe(options.onConsent, { ...next, choices: { ...choices }, covered: [...covered] });
    scan();
    if (!started) publish();
    else if (revoked) reloadIfAsked();
  }

  const api: Consent = {
    start() {
      if (started || typeof window === "undefined") return api;
      started = true;
      keepExisting();
      record = parseRecord(store.get(), now(), maxAgeDays, revision);
      guard = installGuard((name, kind) => {
        if (!name) return !enforce;
        const c = see(name, kind);
        return !enforce || allowed(c);
      }, now);

      const listen = (target: EventTarget, type: string, fn: (event: Event) => void) => {
        target.addEventListener(type, fn);
        undo.push(() => target.removeEventListener(type, fn));
      };
      listen(window, "storage", (event) => {
        const { key, newValue } = event as StorageEvent;
        // Only other pages cause this event: what they save is not ours to delete.
        if (key !== null && newValue !== null) STORAGES.forEach((kind) => kept.add(`${kind}|${key}`));
        if (key === null || key === storageKey) scan();
      });
      listen(document, "visibilitychange", () => {
        // Back on this page: another one may have saved something meanwhile. What this one wrote was scanned on leaving.
        if (document.visibilityState === "visible") keepExisting();
        scan();
      });
      const cookieStore = (window as unknown as { cookieStore?: EventTarget }).cookieStore;
      if (cookieStore?.addEventListener) listen(cookieStore, "change", scan);
      else {
        const timer = window.setInterval(scan, 2000);
        undo.push(() => window.clearInterval(timer));
      }
      resources.start(autoBlock);
      scan();
      void delivery.flush();
      return api;
    },
    stop() {
      if (!started) return;
      started = false;
      undo.splice(0).forEach((fn) => fn());
      resources.stop();
      guard?.restore();
    },
    get state() {
      return state;
    },
    subscribe(fn) {
      subscribers.add(fn);
      safe(fn, state);
      return () => void subscribers.delete(fn);
    },
    allows(category, vendor) {
      if (category === "necessary") return true;
      if (!isConsentCategory(category)) return false;
      if (vendor === undefined) {
        // An earlier "yes" says nothing about a vendor that joined since.
        const pending = state.entries.some((e) => e.category === category && !isAllowed(e, current()));
        return current()?.choices[category] === true && !pending;
      }
      // The exemption of one entry says nothing about the others of the same vendor.
      const known = state.entries.filter((e) => e.category === category && (e.vendor ?? "") === vendor);
      const exempt = known.length > 0 && known.every((e) => e.exempt);
      return isAllowed({ category, vendor, exempt }, current());
    },
    // A category refused earlier and not offered here stays refused: the visitor did not see it.
    acceptAll: () => choose((_, previous, asked) => asked || previous === true),
    refuseAll: () => choose(() => false),
    save(choices) {
      if (CONSENT_CATEGORIES.some((c) => !["boolean", "undefined"].includes(typeof choices[c]))) {
        return console.error("[cookie-consent] save() was ignored: each answer must be true or false.");
      }
      choose((c) => choices[c], choices);
    },
    withdraw: () => choose(() => false),
    open() {
      opened = true;
      publish();
    },
    close() {
      opened = false;
      publish();
    },
    whenAllowed(category, fn, vendor) {
      if (api.allows(category, vendor)) {
        safe(fn, undefined);
        return () => {};
      }
      const item = { category, vendor, fn };
      waiting.add(item);
      return () => void waiting.delete(item);
    },
    setNotice(source) {
      notice = source;
    },
    declare(declarations) {
      registry.add(declarations);
      if (started) scan();
      else publish();
    },
  };

  update();
  return api;
}
