import type { Classification } from "./registry.js";
import type { Category } from "./types.js";

/** What the consent engine answers about third-party resources. */
export interface ResourceHooks {
  byHost(host: string): Classification | undefined;
  allowed(c: Classification): boolean;
  /** A third-party resource was met: its category and vendor must be offered to the visitor. */
  found(name: string, c: Classification): void;
}

type Target = HTMLScriptElement | HTMLIFrameElement | HTMLImageElement;
const SELECTOR = 'script[type="text/plain"][data-consent], iframe[data-consent][data-src], img[data-consent][data-src]';
const CATEGORIES = ["necessary", "functional", "analytics", "marketing"];

const hostOf = (url: string): string | undefined => {
  try {
    const u = new URL(url, document.baseURI);
    return u.protocol === "http:" || u.protocol === "https:" ? u.hostname : undefined;
  } catch {
    return undefined;
  }
};

/** Holds third-party scripts, iframes and images until consent, and activates `data-consent` markup. */
export function createResources(hooks: ResourceHooks) {
  const held = new Map<Target, { url: string; value: unknown; classification: Classification }>();
  const reported = new WeakSet<Element>();
  const activated = new WeakSet<Element>();
  const nativeSrc = new Map<string, (el: Element, value: unknown) => void>();
  let undo: (() => void)[] = [];
  let running = false;
  let loading = false;

  const setSrc = (el: Target, value: unknown) => {
    const native = nativeSrc.get(el.localName);
    if (native) native(el, value);
    else (el as { src: unknown }).src = value;
  };

  /** True when the request must not happen yet. */
  function hold(el: Target, value: unknown): boolean {
    const url = String(value);
    const host = url ? hostOf(url) : undefined;
    const classification = host ? hooks.byHost(host) : undefined;
    held.delete(el);
    if (!classification) return false;
    hooks.found(host!, classification);
    if (hooks.allowed(classification)) return false;
    held.set(el, { url, value, classification });
    return true;
  }

  function classificationOf(el: Element): Classification | undefined {
    const category = el.getAttribute("data-consent")!;
    if (!CATEGORIES.includes(category)) return undefined;
    return {
      category: category as Category,
      vendor: el.getAttribute("data-consent-vendor") ?? undefined,
      exempt: category === "necessary",
      source: "declared",
    };
  }

  function activateScript(old: HTMLScriptElement): boolean {
    const script = document.createElement("script");
    for (const { name, value } of Array.from(old.attributes)) {
      if (!["type", "data-src", "data-type", "src"].includes(name)) script.setAttribute(name, value);
    }
    const type = old.getAttribute("data-type");
    if (type) script.type = type;
    script.nonce = old.nonce || old.getAttribute("nonce") || "";
    script.async = false;
    const src = old.getAttribute("data-src");
    activated.add(script);
    if (src) {
      running = true;
      const next = () => {
        running = false;
        activate();
      };
      script.addEventListener("load", next);
      script.addEventListener("error", next);
      setSrc(script, src);
    } else {
      script.textContent = old.textContent;
    }
    old.replaceWith(script);
    return !src;
  }

  /** Activates allowed markup; scripts run one at a time, in document order. */
  function activate(): void {
    if (loading) return;
    for (const el of Array.from(document.querySelectorAll<Target>(SELECTOR))) {
      const c = classificationOf(el);
      if (!c) continue;
      if (!reported.has(el)) {
        reported.add(el);
        const url = el.getAttribute("data-src");
        const host = url ? hostOf(url) : undefined;
        hooks.found((host !== location.hostname && host) || c.vendor || el.localName, c);
      }
      if (activated.has(el) || !hooks.allowed(c)) continue;
      if (el instanceof HTMLScriptElement) {
        if (running) continue;
        activated.add(el);
        if (!activateScript(el)) continue;
      } else {
        activated.add(el);
        setSrc(el, el.getAttribute("data-src"));
        el.removeAttribute("data-src");
      }
    }
  }

  function patch(): void {
    for (const Element_ of [HTMLScriptElement, HTMLIFrameElement, HTMLImageElement]) {
      const descriptor = Object.getOwnPropertyDescriptor(Element_.prototype, "src");
      if (!descriptor?.set) continue;
      const native = descriptor.set;
      const tag = Element_ === HTMLScriptElement ? "script" : Element_ === HTMLIFrameElement ? "iframe" : "img";
      nativeSrc.set(tag, (el, value) => native.call(el, value));
      let active = true;
      const patched = function (this: Target, value: unknown) {
        if (!active || !hold(this, value)) native.call(this, value);
      };
      Object.defineProperty(Element_.prototype, "src", { ...descriptor, set: patched });
      undo.push(() => {
        active = false;
        if (Object.getOwnPropertyDescriptor(Element_.prototype, "src")?.set === patched) {
          Object.defineProperty(Element_.prototype, "src", descriptor);
        }
      });
    }
    const native = Element.prototype.setAttribute;
    let active = true;
    const patched = function (this: Element, ...args: [string, string]) {
      const isTarget = this instanceof HTMLScriptElement || this instanceof HTMLIFrameElement || this instanceof HTMLImageElement;
      if (active && isTarget && String(args[0]).toLowerCase() === "src" && hold(this as Target, args[1])) return;
      native.apply(this, args);
    };
    Element.prototype.setAttribute = patched;
    undo.push(() => {
      active = false;
      if (Element.prototype.setAttribute === patched) Element.prototype.setAttribute = native;
    });
  }

  return {
    start(autoBlock: boolean): void {
      if (autoBlock) patch();
      loading = document.readyState === "loading";
      const ready = () => {
        loading = false;
        activate();
      };
      if (loading) {
        document.addEventListener("DOMContentLoaded", ready, { once: true });
        undo.push(() => document.removeEventListener("DOMContentLoaded", ready));
      }
      const observer = new MutationObserver((mutations) => {
        const relevant = mutations.some((m) =>
          Array.from(m.addedNodes).some((n) => n instanceof Element && (n.matches("[data-consent]") || n.querySelector("[data-consent]"))),
        );
        if (relevant) activate();
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      undo.push(() => observer.disconnect());
      activate();
    },
    /** Call after consent changed. */
    release(): void {
      for (const [el, { value, classification }] of Array.from(held)) {
        if (!hooks.allowed(classification)) continue;
        held.delete(el);
        setSrc(el, value);
      }
      activate();
    },
    stop(): void {
      undo.splice(0).forEach((fn) => fn());
      // `held` is kept: nothing is released without consent, and a restart can still do it.
      running = false;
    },
  };
}
