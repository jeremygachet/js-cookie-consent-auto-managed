import { CONSENT_CATEGORIES } from "../core/record.js";
import type { Consent, ConsentCategory, ConsentState, Entry, Lang } from "../core/types.js";
import { localize, noticeText } from "./notice.js";
import { css } from "./styles.js";
import { type Template, templateCss } from "./templates.js";
import { resolveLang, texts as builtIn, type Texts } from "./texts.js";

/** Options of the built-in interface. */
export interface BannerOptions {
  /**
   * Look and animation. Default: `"card"`. A name of your own starts from the look of `card`: give it its variables in
   * your style sheet, under `[data-consent-host][data-template="your-name"]`.
   */
  template?: Template | (string & {});
  /** Default: the language of `<html lang>`, then English. */
  lang?: Lang;
  /** Replaces some of the built-in texts. */
  texts?: Partial<Texts>;
  /** Address of your privacy or cookie policy. */
  privacyUrl?: string;
  /**
   * Shows a permanent button that reopens the choices. Default: `true`, because withdrawing must stay as easy as
   * accepting. Turn it off if each page has an element with `data-consent-open`.
   */
  floatingButton?: boolean;
  /**
   * Where the banner goes in the page. Default: `"start"`, so that the first press of Tab reaches it. The look does not
   * change. `"end"` puts it after everything else.
   */
  place?: "start" | "end";
  /** CSS added after the template, for what the variables do not cover. */
  css?: string;
}

/** Handle of a mounted interface. */
export interface Banner {
  /** Removes the interface and its listeners. */
  destroy(): void;
}

const mounted = new WeakMap<Consent, Banner>();
const ORDER = ["necessary", ...CONSENT_CATEGORIES, "unclassified"] as const;

type Props = Record<string, string>;

/** Creates an element. Text goes in as text, never as HTML. */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

/**
 * One row per declared pattern, and a third-party resource only when no cookie or storage row already describes its
 * provider. An exempt row does not describe a resource that needs consent.
 */
function rows(entries: readonly Entry[]): Entry[] {
  const patterns = new Set(entries.filter((e) => e.source === "declared" && e.name === e.pattern).map((e) => `${e.kind}|${e.pattern}`));
  const stored = entries.filter((e) => e.kind !== "resource");
  const isDescribed = (r: Entry) => stored.some((e) => e.category === r.category && e.vendor === r.vendor && (r.exempt || !e.exempt));
  return entries.filter((e) =>
    e.kind === "resource"
      ? !isDescribed(e)
      : !(e.source === "declared" && e.name !== e.pattern && patterns.has(`${e.kind}|${e.pattern}`)),
  );
}

/**
 * Adds the banner and the preferences panel to the page, in a shadow root the styles of the site cannot break.
 *
 * Refusing and accepting use the same class on purpose: no template or variable can make one stand out.
 */
export function mountBanner(consent: Consent, options: BannerOptions = {}): Banner {
  if (typeof document === "undefined") return { destroy() {} };
  const existing = mounted.get(consent);
  if (existing) return existing;

  const lang = resolveLang(options.lang);
  const { template = "card", floatingButton = true, place = "start" } = options;
  const t: Texts = { ...builtIn[lang], ...options.texts };

  const host = h("div", { "data-consent-host": "", "data-template": template, lang });
  const shadow = host.attachShadow({ mode: "open" });
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css + templateCss + (options.css ?? ""));
    shadow.adoptedStyleSheets = [sheet];
  } catch {
    /* no constructable stylesheets: unstyled, still usable */
  }

  const button = (part: string, className: string, label: string, onClick: () => void) => {
    const b = h("button", { type: "button", part: `button ${part}`, class: className }, label);
    b.addEventListener("click", onClick);
    return b;
  };

  const message = h("p", { part: "message" }, t.message, " ");
  if (options.privacyUrl) message.append(h("a", { href: options.privacyUrl, part: "privacy-link" }, t.privacy));
  // The purposes asked for are stated on the first layer, before any choice.
  const purposes = h("ul", { part: "purposes", class: "purposes" });
  const customize = button("customize", "secondary", t.customize, () => consent.open());
  const banner = h(
    "section",
    { part: "banner", class: "surface banner", role: "region", "aria-labelledby": "banner-title" },
    h("div", { class: "words" }, h("h2", { id: "banner-title", part: "title" }, t.label), message, purposes),
    h(
      "div",
      { class: "actions" },
      button("refuse", "choice", t.refuse, () => consent.refuseAll()),
      button("accept", "choice", t.accept, () => consent.acceptAll()),
      customize,
    ),
  );

  /** Switches the visitor moved but has not saved. */
  const pending = new Map<ConsentCategory, boolean>();
  const list = h("div");
  const dialog = h(
    "div",
    { part: "panel", class: "panel", role: "dialog", "aria-modal": "true", "aria-labelledby": "title", tabindex: "-1" },
    h("h2", { id: "title" }, t.title),
    h("p", {}, t.intro),
    list,
    h(
      "div",
      { class: "actions" },
      button("refuse", "choice", t.refuse, () => consent.refuseAll()),
      button("accept", "choice", t.accept, () => consent.acceptAll()),
      button("save", "secondary", t.save, () => consent.save(Object.fromEntries(Array.from(list.querySelectorAll("input"), (i) => [i.dataset.category!, i.checked])))),
      button("close", "secondary", t.close, () => consent.close()),
    ),
  );
  const backdrop = h("div", { part: "backdrop", class: "surface backdrop" }, dialog);
  const floating = button("floating-button", "floating", t.reopen, () => consent.open());
  shadow.append(banner, backdrop, floating);
  backdrop.hidden = true;

  let asked = "";
  function renderPurposes(state: ConsentState): void {
    const categories = CONSENT_CATEGORIES.filter((c) => state.entries.some((e) => e.category === c && !e.exempt));
    if (categories.join() === asked) return;
    asked = categories.join();
    purposes.replaceChildren(...categories.map((c) => h("li", {}, h("strong", {}, t[c]), h("span", { class: "colon" }, lang === "fr" ? "\u00a0: " : ": "), h("span", {}, t[`${c}Help`]))));
  }

  /** What the visitor reads about an entry. An entry the site declares without a vendor is its own. */
  const cells = (e: Entry): [label: string, value: string][] => [
    [t.name, e.name],
    [t.vendor, e.vendor ?? (e.source === "declared" ? t.thisSite : "")],
    [t.purpose, localize(e.purpose, lang)],
    [t.duration, localize(e.duration, lang)],
  ];

  let rendered = "";
  function renderList(state: ConsentState): void {
    const all = rows(state.entries);
    const key = JSON.stringify(all.map((e) => [e.name, e.kind, e.category, e.vendor]));
    if (key === rendered) return;
    rendered = key;
    const focused = (shadow.activeElement as HTMLElement | null)?.dataset.category;
    list.replaceChildren();
    for (const category of ORDER) {
      const entries = all.filter((e) => e.category === category);
      if (!entries.length) continue;
      const head = h("div", { class: "head" }, h("h3", { id: `h-${category}` }, t[category]));
      if (category !== "necessary" && category !== "unclassified" && entries.some((e) => !e.exempt)) {
        const input = h("input", { type: "checkbox", part: "switch", "aria-labelledby": `h-${category}`, "aria-describedby": `d-${category}`, "data-category": category });
        // Off as soon as one vendor of the category has not been accepted, so that a new one is never pre-ticked.
        const accepted = state.entries.every((e) => e.category !== category || e.exempt || consent.allows(category, e.vendor ?? ""));
        input.checked = pending.get(category) ?? accepted;
        input.addEventListener("change", () => pending.set(category, input.checked));
        head.append(h("label", { class: "switch" }, input));
      } else if (category !== "unclassified") head.append(h("span", {}, t.alwaysActive));
      const table = h(
        "table",
        // The roles survive the block layout of narrow screens.
        { role: "table", "aria-labelledby": `h-${category}` },
        h("thead", {}, h("tr", {}, ...[t.name, t.vendor, t.purpose, t.duration].map((label) => h("th", { scope: "col" }, label)))),
        h(
          "tbody",
          {},
          ...entries.map((e) => h("tr", { role: "row" }, ...cells(e).map(([label, value]) => h("td", { role: "cell", "data-label": label }, value)))),
        ),
      );
      list.append(h("section", { class: "category", part: "category" }, head, h("p", { id: `d-${category}` }, t[`${category}Help`]), table));
    }
    if (focused) list.querySelector<HTMLInputElement>(`input[data-category="${focused}"]`)?.focus();
  }

  let opener: HTMLElement | null = null;
  let isOpen = false;
  function render(state: ConsentState): void {
    if (state.open && !isOpen) {
      opener = (shadow.activeElement ?? document.activeElement) as HTMLElement | null;
      pending.clear();
      rendered = "";
    }
    if (state.needsPrompt && banner.hidden && document.activeElement !== host) put(true);
    banner.hidden = !state.needsPrompt || state.open;
    floating.hidden = !floatingButton || state.needsPrompt || state.open;
    backdrop.hidden = !state.open;
    renderPurposes(state);
    if (state.open) renderList(state);
    if (state.open && !isOpen) dialog.focus();
    if (!state.open && isOpen) {
      // The opener may be hidden now: fall back to the floating button.
      const target = opener && opener !== document.body && opener.isConnected && !opener.closest("[hidden]") ? opener : floating;
      if (!target.hidden) target.focus();
    }
    isOpen = state.open;
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!isOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      consent.close();
    } else if (event.key === "Tab") {
      const items = Array.from(dialog.querySelectorAll<HTMLElement>("button, input, a[href]"));
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = shadow.activeElement;
      const inside = active !== null && active !== dialog && dialog.contains(active);
      if (event.shiftKey ? !inside || active === first : !inside || active === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
  }

  function onClick(event: MouseEvent): void {
    const trigger = event.target instanceof Element && event.target.closest("[data-consent-open]");
    if (!trigger) return;
    event.preventDefault();
    (trigger as HTMLElement).focus();
    consent.open();
  }

  /** Before the page while there is a question, for the keyboard. After it for the permanent button alone. */
  function put(asking: boolean): void {
    const first = asking && place === "start";
    if (first && document.body?.firstChild !== host) document.body?.prepend(host);
    else if (!host.isConnected) document.body?.append(host);
  }
  const attach = () => {
    if (!host.isConnected) put(consent.state.needsPrompt);
  };
  attach();
  // Turbo and friends replace <body>: put the host back.
  const observer = new MutationObserver(attach);
  observer.observe(document.documentElement, { childList: true });
  document.addEventListener("DOMContentLoaded", attach);
  document.addEventListener("keydown", onKeydown, true);
  document.addEventListener("click", onClick);
  consent.setNotice(() => ({ lang, text: noticeText(lang, t, options.privacyUrl, consent.state.entries) }));
  const unsubscribe = consent.subscribe(render);

  const handle: Banner = {
    destroy() {
      unsubscribe();
      consent.setNotice();
      observer.disconnect();
      document.removeEventListener("DOMContentLoaded", attach);
      document.removeEventListener("keydown", onKeydown, true);
      document.removeEventListener("click", onClick);
      host.remove();
      mounted.delete(consent);
    },
  };
  mounted.set(consent, handle);
  return handle;
}
