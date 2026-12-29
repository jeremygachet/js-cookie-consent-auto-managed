import type { Consent, ConsentCategory, ConsentState, Entry, Lang } from "../core/types.js";
import { css } from "./styles.js";
import { texts as builtIn, type Texts } from "./texts.js";

export interface BannerOptions {
  lang?: Lang;
  texts?: Partial<Texts>;
  privacyUrl?: string;
  floatingButton?: boolean;
}

export interface Banner {
  destroy(): void;
}

const mounted = new WeakMap<Consent, Banner>();
const ORDER = ["necessary", "functional", "analytics", "marketing", "unclassified"] as const;

type Props = Record<string, string>;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

/**
 * One row per declared pattern, and a third-party resource only when no cookie
 * or storage row already describes its provider.
 */
function rows(entries: readonly Entry[]): Entry[] {
  const patterns = new Set(entries.filter((e) => e.source === "declared" && e.name === e.pattern).map((e) => `${e.kind}|${e.pattern}`));
  const described = new Set(entries.filter((e) => e.kind !== "resource").map((e) => `${e.category}|${e.vendor}`));
  return entries.filter((e) =>
    e.kind === "resource"
      ? !described.has(`${e.category}|${e.vendor}`)
      : !(e.source === "declared" && e.name !== e.pattern && patterns.has(`${e.kind}|${e.pattern}`)),
  );
}

export function mountBanner(consent: Consent, options: BannerOptions = {}): Banner {
  if (typeof document === "undefined") return { destroy() {} };
  const existing = mounted.get(consent);
  if (existing) return existing;

  const lang: Lang = options.lang ?? (document.documentElement.lang.toLowerCase().startsWith("fr") ? "fr" : "en");
  const t: Texts = { ...builtIn[lang], ...options.texts };
  const local = (value: Entry["purpose"]) => (typeof value === "string" ? value : (value?.[lang] ?? ""));

  const host = h("div", { "data-consentinel-host": "" });
  const shadow = host.attachShadow({ mode: "open" });
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
  } catch {
    /* no constructable stylesheets: unstyled, still usable */
  }

  const button = (part: string, className: string, label: string, onClick: () => void) => {
    const b = h("button", { type: "button", part: `button ${part}`, class: className }, label);
    b.addEventListener("click", onClick);
    return b;
  };

  const message = h("p", {}, t.message, " ");
  if (options.privacyUrl) message.append(h("a", { href: options.privacyUrl, part: "privacy-link" }, t.privacy));
  // The purposes asked for are stated on the first layer, before any choice.
  const purposes = h("ul", { part: "purposes", class: "purposes" });
  const customize = button("customize", "secondary", t.customize, () => consent.open());
  const banner = h(
    "section",
    { part: "banner", class: "surface banner", role: "region", "aria-label": t.label },
    h("div", { class: "words" }, message, purposes),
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
    const categories = (["functional", "analytics", "marketing"] as const).filter((c) => state.entries.some((e) => e.category === c && !e.exempt));
    if (categories.join() === asked) return;
    asked = categories.join();
    purposes.replaceChildren(...categories.map((c) => h("li", {}, h("strong", {}, t[c]), lang === "fr" ? "\u00a0: " : ": ", t[`${c}Help`])));
  }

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
      if (category === "necessary") head.append(h("span", {}, t.alwaysActive));
      else if (category !== "unclassified" && entries.some((e) => !e.exempt)) {
        const input = h("input", { type: "checkbox", part: "switch", "aria-labelledby": `h-${category}`, "aria-describedby": `d-${category}`, "data-category": category });
        input.checked = pending.get(category) ?? state.choices[category] === true;
        input.addEventListener("change", () => pending.set(category, input.checked));
        head.append(h("label", { class: "switch" }, input));
      } else if (category !== "unclassified") head.append(h("span", {}, t.alwaysActive));
      const table = h(
        "table",
        { "aria-labelledby": `h-${category}` },
        h("thead", {}, h("tr", {}, ...[t.name, t.vendor, t.purpose, t.duration].map((label) => h("th", { scope: "col" }, label)))),
        h(
          "tbody",
          {},
          ...entries.map((e) => h("tr", {}, ...[e.name, e.vendor ?? "", local(e.purpose), local(e.duration)].map((v) => h("td", {}, v)))),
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
    banner.hidden = !state.needsPrompt || state.open;
    floating.hidden = !options.floatingButton || state.needsPrompt || state.open;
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
    const trigger = event.target instanceof Element && event.target.closest("[data-consentinel-open]");
    if (!trigger) return;
    event.preventDefault();
    (trigger as HTMLElement).focus();
    consent.open();
  }

  const attach = () => {
    if (!host.isConnected && document.body) document.body.append(host);
  };
  attach();
  // Turbo and friends replace <body>: put the host back.
  const observer = new MutationObserver(attach);
  observer.observe(document.documentElement, { childList: true });
  document.addEventListener("DOMContentLoaded", attach);
  document.addEventListener("keydown", onKeydown, true);
  document.addEventListener("click", onClick);
  const unsubscribe = consent.subscribe(render);

  const handle: Banner = {
    destroy() {
      unsubscribe();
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
