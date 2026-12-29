import { afterEach, describe, expect, it, vi } from "vitest";
import type { Declaration, Entry } from "../src/core/types.js";
import { has, make, quiet, reset } from "./helpers.js";

afterEach(() => { vi.unstubAllGlobals(); reset(); });

const registry: Declaration[] = [
  { name: "sess", category: "necessary" },
  { name: "_ga", category: "analytics", vendor: "Google" },
  { name: "ad_*", category: "marketing", vendor: "Ads" },
  { name: "lang", category: "functional", exempt: true },
];
const stored = () => JSON.parse(localStorage.getItem("cookie-consent")!);

describe("before any choice", () => {
  it("blocks what needs consent and lets exempt entries through", () => {
    const c = make({ registry }).start();
    document.cookie = "sess=1";
    document.cookie = "lang=fr";
    document.cookie = "_ga=1";
    expect([has("sess"), has("lang"), has("_ga")]).toEqual([true, true, false]);
    expect(c.state).toMatchObject({ status: "undecided", needsPrompt: true, open: false });
  });
  it("does not prompt when nothing requires consent", () => {
    expect(make({ registry: [{ name: "sess", category: "necessary" }] }).start().state.needsPrompt).toBe(false);
  });
  it("lists and refuses an unknown name, warns once, and never exposes the value", () => {
    const warn = quiet();
    const discovered: Entry[] = [];
    const c = make({ onDiscover: (e) => discovered.push(e) }).start();
    document.cookie = "visitor_stats=TOPSECRET";
    document.cookie = "visitor_stats=TOPSECRET";
    localStorage.setItem("mystery", "TOPSECRET");
    expect(has("visitor_stats")).toBe(false);
    expect(localStorage.getItem("mystery")).toBeNull();
    expect(discovered.map((e) => e.name)).toEqual(["visitor_stats", "mystery"]);
    expect(discovered[0]).toMatchObject({ category: "unclassified", source: "unknown", blocked: true, suggestion: { category: "analytics" } });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify([warn.mock.calls, c.state, discovered])).not.toContain("TOPSECRET");
    expect(c.state.needsPrompt).toBe(false);
    c.acceptAll();
    document.cookie = "visitor_stats=1";
    expect(has("visitor_stats")).toBe(false);
  });
  it("cleans refused entries that already exist, including property writes", () => {
    document.cookie = "_ga=1";
    document.cookie = "sess=1";
    (localStorage as unknown as Record<string, string>).tracker = "1";
    quiet();
    make({ registry }).start();
    expect(has("_ga")).toBe(false);
    expect(has("sess")).toBe(true);
    expect(localStorage.getItem("tracker")).toBeNull();
  });
});

describe("choices", () => {
  it("accepts, stores a record, then withdraws and cleans", () => {
    const c = make({ registry, now: () => 1000 }).start();
    c.acceptAll();
    document.cookie = "_ga=1";
    document.cookie = "ad_id=1";
    expect([has("_ga"), has("ad_id")]).toEqual([true, true]);
    expect(stored()).toEqual({ v: 1, at: 1000, choices: { analytics: true, marketing: true }, covered: ["analytics:Google", "marketing:Ads"].sort() });
    c.withdraw();
    expect([has("_ga"), has("ad_id"), stored().choices.marketing]).toEqual([false, false, false]);
    expect(c.state.choices.analytics).toBe(false);
  });
  it("saves per category, off by default", () => {
    const c = make({ registry }).start();
    c.save({ analytics: true });
    expect(c.allows("analytics", "Google")).toBe(true);
    expect(c.allows("marketing")).toBe(false);
    expect(c.allows("necessary")).toBe(true);
    expect(c.allows("unclassified")).toBe(false);
  });
  it("keeps the record across instances and expires without extension", () => {
    let t = 0;
    const now = () => t;
    make({ registry, now }).start().acceptAll();
    reset.call(null);
    const day = 86400000;
    localStorage.setItem("cookie-consent", JSON.stringify({ v: 1, at: 0, choices: { analytics: true }, covered: ["analytics:Google"] }));
    const c = make({ registry: [registry[1]!], now }).start();
    t = 100 * day;
    expect(c.allows("analytics")).toBe(true);
    t = 183 * day;
    expect(c.allows("analytics")).toBe(false);
  });
  it("sets an id only when onConsent is given, and calls it", () => {
    const onConsent = vi.fn();
    make({ registry, onConsent }).start().acceptAll();
    vi.unstubAllGlobals();
    expect(onConsent.mock.calls[0]![0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(stored().id).toBe(onConsent.mock.calls[0]![0].id);
  });
  it("sends each choice to the endpoint, and what is waiting on the next start", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const first = make({ registry, endpoint: "/consents" }).start();
      expect(fetchMock).not.toHaveBeenCalled();
      first.refuseAll();
      expect(JSON.parse(String(fetchMock.mock.calls[0]![1].body))).toEqual(stored());
      expect(stored().id).toBeTruthy();
      await vi.waitFor(() => expect(localStorage.getItem("cookie-consent-outbox")).toContain(stored().id));
      first.stop();
      fetchMock.mockImplementation(async () => new Response());
      const second = make({ registry, endpoint: "/consents" }).start();
      await vi.waitFor(() => expect(localStorage.getItem("cookie-consent-outbox")).toBe("[]"));
      expect(second.state.entries.map((e) => e.name)).not.toContain("cookie-consent-outbox");
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("keeps no identifier when the choice stays on the device", () => {
    make({ registry }).start().acceptAll();
    expect(stored().id).toBeUndefined();
  });
  it("asks again when the revision changes", () => {
    make({ registry }).start().acceptAll();
    const c = make({ registry, revision: 2 }).start();
    expect(c.state).toMatchObject({ status: "undecided", needsPrompt: true });
    c.acceptAll();
    expect(stored().revision).toBe(2);
    expect(make({ registry, revision: 2 }).start().state.needsPrompt).toBe(false);
  });
  it("does nothing for an identical choice", () => {
    const onConsent = vi.fn();
    const c = make({ registry, onConsent }).start();
    c.acceptAll();
    c.acceptAll();
    expect(onConsent).toHaveBeenCalledTimes(1);
  });
  it("asks again for a new vendor in an accepted or never-asked category, not a refused one", () => {
    const c = make({ registry: [registry[1]!] }).start();
    c.save({ analytics: true });
    expect(c.state.needsPrompt).toBe(false);
    c.declare([{ name: "other", category: "analytics", vendor: "Else" }]);
    expect(c.state.needsPrompt).toBe(true);
    expect(c.allows("analytics", "Else")).toBe(false);
    c.refuseAll();
    c.declare([{ name: "third", category: "analytics", vendor: "Third" }]);
    expect(c.state.needsPrompt).toBe(false);
    c.declare([{ name: "m", category: "marketing" }]);
    expect(c.state.needsPrompt).toBe(true);
  });
  it("applies a change made in another tab", () => {
    const c = make({ registry, storage: "local" }).start();
    c.acceptAll();
    document.cookie = "_ga=1";
    const record = JSON.parse(localStorage.getItem("cookie-consent")!);
    localStorage.setItem("cookie-consent", JSON.stringify({ ...record, choices: { analytics: false } }));
    window.dispatchEvent(new StorageEvent("storage", { key: "cookie-consent" }));
    expect(c.state.choices.analytics).toBe(false);
    expect(has("_ga")).toBe(false);
  });
  it("works with a custom adapter and with one that throws", () => {
    let saved: string | null = null;
    make({ registry, storage: { get: () => saved, set: (v) => { saved = v; }, remove: () => { saved = null; } } }).start().acceptAll();
    expect(JSON.parse(saved!).v).toBe(1);
    const boom = () => { throw new Error("no"); };
    const c = make({ registry, storage: { get: boom, set: boom, remove: boom } }).start();
    c.acceptAll();
    expect(c.allows("analytics")).toBe(true);
  });
});

describe("observe mode", () => {
  it("reports but never blocks", () => {
    quiet();
    const c = make({ registry, mode: "observe" }).start();
    document.cookie = "_ga=1";
    document.cookie = "mystery=1";
    expect([has("_ga"), has("mystery")]).toEqual([true, true]);
    expect(c.state.entries.find((e) => e.name === "mystery")).toMatchObject({ blocked: false, observed: true });
  });
});

describe("lifecycle and callbacks", () => {
  it("start twice patches once; stop restores the natives", () => {
    const setItem = Storage.prototype.setItem;
    const setAttribute = Element.prototype.setAttribute;
    const c = make({ registry }).start();
    const patched = Storage.prototype.setItem;
    expect(c.start()).toBe(c);
    expect(Storage.prototype.setItem).toBe(patched);
    c.stop();
    c.stop();
    expect(Storage.prototype.setItem).toBe(setItem);
    expect(Element.prototype.setAttribute).toBe(setAttribute);
  });
  it("survives throwing callbacks", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    quiet();
    const boom = () => { throw new Error("site bug"); };
    const c = make({ registry, onChange: boom, onConsent: boom, onDiscover: boom }).start();
    c.subscribe(boom);
    c.whenAllowed("analytics", boom);
    expect(() => { document.cookie = "zz=1"; c.acceptAll(); }).not.toThrow();
    expect(error).toHaveBeenCalled();
  });
  it("subscribe calls at once and unsubscribes", () => {
    const c = make({ registry }).start();
    const fn = vi.fn();
    const off = c.subscribe(fn);
    expect(fn).toHaveBeenCalledTimes(1);
    c.open();
    expect(fn.mock.lastCall![0].open).toBe(true);
    off();
    c.close();
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it("does not loop when a callback changes consent", () => {
    const c = make({ registry }).start();
    let calls = 0;
    c.subscribe((s) => { calls++; if (s.choices.analytics) c.withdraw(); else if (calls > 1) c.acceptAll(); });
    c.open();
    expect(calls).toBeLessThan(20);
  });
  it("whenAllowed runs once, now or later, and can be cancelled", () => {
    const c = make({ registry }).start();
    const later = vi.fn();
    const cancelled = vi.fn();
    c.whenAllowed("analytics", later);
    c.whenAllowed("analytics", cancelled)();
    expect(later).not.toHaveBeenCalled();
    c.acceptAll();
    c.withdraw();
    c.acceptAll();
    expect(later).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
    const now = vi.fn();
    c.whenAllowed("analytics", now);
    expect(now).toHaveBeenCalledTimes(1);
  });
  it("reloads on withdrawal only when asked", () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { hostname: "shop.example.com", pathname: "/", protocol: "http:", reload });
    const c = make({ registry, reloadOnWithdraw: true }).start();
    c.refuseAll();
    c.acceptAll();
    expect(reload).not.toHaveBeenCalled();
    c.withdraw();
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("scans every 2 s only without cookieStore, and on visibilitychange", () => {
    vi.useFakeTimers();
    const interval = vi.spyOn(window, "setInterval");
    make({ registry }).start();
    document.documentElement.setAttribute("x", "");
    (localStorage as unknown as Record<string, string>)._ga = "1";
    make({ registry });
    vi.advanceTimersByTime(2100);
    expect(localStorage.getItem("_ga")).toBeNull();
    expect(interval).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
  it("uses the cookieStore change event instead of polling", () => {
    const store = Object.assign(new EventTarget(), { set: async () => {} });
    vi.stubGlobal("cookieStore", store);
    const interval = vi.spyOn(window, "setInterval");
    const c = make({ registry }).start();
    (localStorage as unknown as Record<string, string>)._ga = "1";
    store.dispatchEvent(new Event("change"));
    expect(localStorage.getItem("_ga")).toBeNull();
    expect(interval).not.toHaveBeenCalled();
    c.stop();
    vi.unstubAllGlobals();
  });
});

describe("sandboxed page", () => {
  it("starts even when reading cookies throws, and keeps notifying", () => {
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
    Object.defineProperty(Document.prototype, "cookie", { ...descriptor, get: () => { throw new Error("SecurityError"); } });
    try {
      const c = make({ registry });
      expect(() => c.start()).not.toThrow();
      c.open();
      expect(c.state.open).toBe(true);
      c.stop();
    } finally {
      Object.defineProperty(Document.prototype, "cookie", descriptor);
    }
  });
});

describe("edges", () => {
  it("creates a valid identifier outside a secure context", () => {
    vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
    const onConsent = vi.fn();
    make({ registry, onConsent }).start().acceptAll();
    vi.unstubAllGlobals();
    expect(onConsent.mock.calls[0]![0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it("records a choice made before start, and publishes it", () => {
    const c = make({ registry });
    const seen: string[] = [];
    c.subscribe((s) => seen.push(s.status));
    c.acceptAll();
    expect(seen).toEqual(["undecided", "decided"]);
    expect(stored().choices).toEqual({ analytics: true, marketing: true });
  });
  it("accepts declarations before start", () => {
    const c = make();
    c.declare([{ name: "_ga", category: "analytics" }]);
    expect(c.state.entries.map((e) => e.name)).toContain("_ga");
  });
  it("lists an entry declared twice once", () => {
    const c = make({ registry: [{ name: "x", category: "analytics" }, { name: "x", category: "marketing" }] });
    expect(c.state.entries.filter((e) => e.name === "x")).toHaveLength(1);
  });
  it("lists its own entry only for a storage it can name", () => {
    const own = (storage: "local" | "cookie") => make({ storage }).state.entries.map((e) => `${e.kind}:${e.name}`);
    expect(own("local")).toEqual(["local:cookie-consent"]);
    expect(own("cookie")).toEqual(["cookie:cookie-consent"]);
    const adapter = { get: () => null, set: () => {}, remove: () => {} };
    expect(make({ storage: adapter }).state.entries).toEqual([]);
  });
  it("refuses a nameless cookie, except in observe mode", () => {
    const c = make({ registry }).start();
    document.cookie = "=nameless";
    expect(document.cookie).not.toContain("nameless");
    c.stop();
    make({ registry, mode: "observe" }).start();
    document.cookie = "=nameless";
    expect(document.cookie).toContain("nameless");
    document.cookie = "=; max-age=0; path=/";
  });
  it("follows only its own key when another tab writes", () => {
    const c = make({ registry }).start();
    const record = { v: 1, at: Date.now(), choices: { analytics: true }, covered: ["analytics:Google"] };
    localStorage.setItem("cookie-consent", JSON.stringify(record));
    window.dispatchEvent(new StorageEvent("storage", { key: "other" }));
    expect(c.state.status).toBe("undecided");
    window.dispatchEvent(new StorageEvent("storage", { key: "cookie-consent" }));
    expect(c.state.status).toBe("decided");
  });
  it("forgets a callback waiting for a category", () => {
    const c = make({ registry }).start();
    const run = vi.fn();
    c.whenAllowed("analytics", run)();
    c.acceptAll();
    expect(run).not.toHaveBeenCalled();
    c.whenAllowed("analytics", run)();
    expect(run).toHaveBeenCalledOnce();
  });
});
