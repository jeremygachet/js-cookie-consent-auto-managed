import { CATEGORIES } from "./record.js";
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
/** The types a browser runs. It fetches a script of any other type without telling, or not at all. */
const EXECUTABLE = /^(module|(text|application)\/(x-)?(java|ecma)script)$/;
/** Refused images kept while they are outside the page. Older ones are forgotten. */
const MAX_DETACHED = 100;

const hostOf = (url: string): string | undefined => {
  try {
    const u = new URL(url, document.baseURI);
    return u.protocol === "http:" || u.protocol === "https:" ? u.hostname : undefined;
  } catch {
    return undefined;
  }
};

const isDetached = (el: Target): boolean => el instanceof HTMLImageElement && !el.isConnected;

/** Holds third-party scripts, iframes and images until consent, and activates `data-consent` markup. */
export function createResources(hooks: ResourceHooks) {
  const held = new Map<Target, { value: unknown; classification: Classification }>();
  const reported = new WeakSet<Element>();
  /** Scripts already activated, or that failed to be. */
  const tried = new WeakSet<Element>();
  const nativeSrc = new Map<string, (el: Element, value: unknown) => void>();
  let undo: (() => void)[] = [];
  let running = false;
  let loading = false;

  /** A failure on one element, under Trusted Types for example, must not stop the others. */
  const attempt = (fn: () => void) => {
    try {
      fn();
    } catch (error) {
      console.error("[cookie-consent] a resource could not be activated:", error);
    }
  };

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
    held.set(el, { value, classification });
    forget();
    return true;
  }

  /** A script that sends a new beacon at each page view must not fill the memory. */
  function forget(): void {
    if (held.size <= MAX_DETACHED) return;
    const detached = Array.from(held.keys()).filter(isDetached);
    for (const el of detached.slice(0, -MAX_DETACHED)) held.delete(el);
  }

  /** Loads what was held and is allowed now. */
  function releaseHeld(): void {
    for (const [el, { value, classification }] of Array.from(held)) {
      // An image outside the page is mostly a beacon about what was done before consent. It loads if it is inserted.
      if (isDetached(el) || !hooks.allowed(classification)) continue;
      held.delete(el);
      attempt(() => setSrc(el, value));
    }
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

  function activateScript(old: HTMLScriptElement): void {
    const script = document.createElement("script");
    for (const { name, value } of Array.from(old.attributes)) {
      if (!["type", "data-src", "data-type", "src"].includes(name)) script.setAttribute(name, value);
    }
    const type = old.getAttribute("data-type")?.trim().toLowerCase();
    if (type) script.type = type;
    script.nonce = old.nonce || old.getAttribute("nonce") || "";
    script.async = false;
    const src = old.getAttribute("data-src");
    if (src) setSrc(script, src);
    else script.textContent = old.textContent;
    const skipped = (type && !EXECUTABLE.test(type)) || (type !== "module" && old.hasAttribute("nomodule"));
    if (src && !skipped) {
      running = true;
      const next = () => {
        running = false;
        activate();
      };
      script.addEventListener("load", next);
      script.addEventListener("error", next);
    }
    old.replaceWith(script);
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
      if (tried.has(el) || !hooks.allowed(c)) continue;
      if (el instanceof HTMLScriptElement) {
        if (running) continue;
        tried.add(el);
        attempt(() => activateScript(el));
      } else {
        // Without the attribute it is no longer selected, until the site gives it another address.
        const src = el.getAttribute("data-src");
        // `found` may have led here already, and activated it.
        if (src === null) continue;
        el.removeAttribute("data-src");
        attempt(() => setSrc(el, src));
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
        if (held.size) releaseHeld();
        const relevant = mutations.some((m) =>
          m.type === "attributes"
            ? (m.target as Element).matches(SELECTOR)
            : Array.from(m.addedNodes).some((n) => n instanceof Element && (n.matches("[data-consent]") || n.querySelector("[data-consent]"))),
        );
        if (relevant) activate();
      });
      observer.observe(document.documentElement, { childList: true, subtree: true, attributeFilter: ["data-consent", "data-src"] });
      undo.push(() => observer.disconnect());
      activate();
    },
    /** Call after consent changed. */
    release(): void {
      releaseHeld();
      activate();
    },
    stop(): void {
      undo.splice(0).forEach((fn) => fn());
      // `held` is kept: nothing is released without consent, and a restart can still do it.
      running = false;
    },
  };
}
