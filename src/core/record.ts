import { cookieAttributes } from "./cookies.js";
import type { Category, ConsentCategory, ConsentRecord, StorageAdapter } from "./types.js";

/** The categories a visitor can accept or refuse, in the order they are shown. */
export const CONSENT_CATEGORIES: ConsentCategory[] = ["functional", "analytics", "marketing"];
/** Name under which the choice is stored. */
export const DEFAULT_KEY = "cookie-consent";
/** Six months, the time the CNIL recommends to keep a choice, refusals included. */
export const DEFAULT_MAX_AGE_DAYS = 182;
/** Every category a declaration or an attribute may name. */
export const CATEGORIES: readonly string[] = ["necessary", ...CONSENT_CATEGORIES];
/** One day, in milliseconds. */
export const DAY = 86400000;
/** Where records wait when the endpoint of the site cannot be reached. */
export const outboxKey = (storageKey: string): string => `${storageKey}-outbox`;

/** What the visitor is asked about: a category for one vendor. */
export const pairOf = (category: Category, vendor?: string): string => `${category}:${vendor ?? ""}`;

/** The rule for one entry: exempt, or its category accepted while its vendor was on the list. */
export function isAllowed(
  c: { category: Category; vendor?: string; exempt: boolean },
  record: ConsentRecord | null,
): boolean {
  if (c.category === "unclassified") return false;
  if (c.exempt || c.category === "necessary") return true;
  return record?.choices[c.category] === true && record.covered.includes(pairOf(c.category, c.vendor));
}

/** Anything invalid, tampered with or expired counts as no choice. */
export function parseRecord(raw: string | null | undefined, now: number, maxAgeDays: number, revision = 1): ConsentRecord | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw);
    const valid =
      r?.v === 1 &&
      (r.revision ?? 1) === revision &&
      Number.isFinite(r.at) &&
      r.at <= now + DAY &&
      now - r.at <= maxAgeDays * DAY &&
      typeof r.choices === "object" && r.choices !== null &&
      Object.entries(r.choices).every(([k, v]) => (CONSENT_CATEGORIES as string[]).includes(k) && typeof v === "boolean") &&
      Array.isArray(r.covered) && r.covered.every((p: unknown) => typeof p === "string") &&
      (r.id === undefined || typeof r.id === "string");
    return valid ? (r as ConsentRecord) : null;
  } catch {
    return null;
  }
}

/** Value of one cookie in a `Cookie` header. Anything malformed gives `null`. */
export function decodeCookieValue(header: string, key: string): string | null {
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq >= 0 && part.slice(0, eq).trim() === key) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Turns the `storage` option into an adapter. */
export function resolveStorage(storage: "local" | "cookie" | StorageAdapter, key: string, maxAgeDays: number): StorageAdapter {
  if (typeof storage === "object") return storage;
  if (storage === "local") {
    return {
      get: () => window.localStorage.getItem(key),
      set: (v) => window.localStorage.setItem(key, v),
      remove: () => window.localStorage.removeItem(key),
    };
  }
  const write = (value: string, maxAge: number) => {
    document.cookie = `${key}=${value}${cookieAttributes(maxAge, location.protocol === "https:")}`;
  };
  return {
    get: () => decodeCookieValue(document.cookie, key),
    set: (v) => write(encodeURIComponent(v), Math.round(maxAgeDays * 86400)),
    remove: () => write("", 0),
  };
}

/** Wraps a storage so that one that throws or loses writes is replaced by memory. */
export function createStore(adapter: StorageAdapter): StorageAdapter {
  let memory: string | null = null;
  let broken = false;
  return {
    get() {
      if (broken) return memory;
      try {
        return adapter.get();
      } catch {
        broken = true;
        return memory;
      }
    },
    set(value) {
      memory = value;
      const write = () => {
        try {
          adapter.set(value);
          return adapter.get() === value;
        } catch {
          return false;
        }
      };
      broken = !write();
      if (!broken) return;
      // Full or too long, probably. The former choice must not outlive this one: remove it, then try again.
      try {
        adapter.remove();
      } catch {
        return;
      }
      broken = !write();
    },
    remove() {
      memory = null;
      try {
        adapter.remove();
      } catch {
        broken = true;
      }
    },
  };
}
