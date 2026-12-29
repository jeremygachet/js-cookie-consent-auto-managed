import { parseCookieWrite } from "./cookies.js";
import type { Kind } from "./types.js";

/** Says whether a write may happen. Only the name ever reaches it. */
export type Decide = (name: string, kind: Kind) => boolean;

/** The installed patches. */
export interface Guard {
  /** The cookie setter found before patching: used for deletions. */
  writeCookie(cookie: string): void;
  restore(): void;
}

/**
 * Puts `decide` in front of every write to cookies and web storage. Deletions always pass.
 *
 * @param decide - Says whether a write may happen.
 * @param now - Clock, used to recognise a cookie written with a past date, which is a deletion.
 */
export function installGuard(decide: Decide, now: () => number): Guard {
  let active = true;
  const undo: (() => void)[] = [];
  // A failure in here must not turn a site's write into an exception.
  const passes = (name: string, kind: Kind) => {
    if (!active) return true;
    try {
      return decide(name, kind);
    } catch (error) {
      console.error("[cookie-consent] guard failed:", error);
      return false;
    }
  };

  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
  if (cookie?.set) {
    const native = cookie.set;
    const patched = function (this: Document, value: string) {
      const write = parseCookieWrite(value, now());
      if (write.deletion || passes(write.name, "cookie")) native.call(this, value);
    };
    Object.defineProperty(Document.prototype, "cookie", { ...cookie, set: patched });
    undo.push(() => {
      // Someone may have patched on top of us: leave theirs, ours is now a pass-through.
      if (Object.getOwnPropertyDescriptor(Document.prototype, "cookie")?.set === patched) {
        Object.defineProperty(Document.prototype, "cookie", cookie);
      }
    });
  }

  const nativeSetItem = Storage.prototype.setItem;
  const areaOf = (storage: Storage): Kind | undefined => {
    try {
      if (storage === window.localStorage) return "local";
      if (storage === window.sessionStorage) return "session";
    } catch {
      /* storage forbidden */
    }
    return undefined;
  };
  const setItem = function (this: Storage, ...args: [string, string]) {
    const kind = areaOf(this);
    if (!kind || passes(String(args[0]), kind)) nativeSetItem.apply(this, args);
  };
  Storage.prototype.setItem = setItem;
  undo.push(() => {
    if (Storage.prototype.setItem === setItem) Storage.prototype.setItem = nativeSetItem;
  });

  const store = (window as unknown as { cookieStore?: { set?: (...args: unknown[]) => Promise<void> } }).cookieStore;
  if (store?.set) {
    const own = Object.getOwnPropertyDescriptor(store, "set");
    const native = store.set;
    const patched = (...args: unknown[]) => {
      const options = (typeof args[0] === "object" && args[0] ? args[0] : { name: args[0] }) as { name?: unknown; expires?: unknown; maxAge?: number };
      const deletion =
        (options.expires != null && Number(options.expires) <= now()) || (options.maxAge != null && options.maxAge <= 0);
      return deletion || passes(String(options.name ?? ""), "cookie") ? native.apply(store, args) : Promise.resolve();
    };
    store.set = patched;
    undo.push(() => {
      if (store.set !== patched) return;
      if (own) Object.defineProperty(store, "set", own);
      else delete store.set;
    });
  }

  return {
    writeCookie: (value) => cookie?.set?.call(document, value),
    restore() {
      active = false;
      undo.splice(0).forEach((fn) => fn());
    },
  };
}
