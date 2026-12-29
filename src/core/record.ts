import { cookieAttributes } from "./cookies.js";
import type { Category, ConsentCategory, ConsentRecord, StorageAdapter } from "./types.js";

export const CONSENT_CATEGORIES: ConsentCategory[] = ["functional", "analytics", "marketing"];
export const DEFAULT_KEY = "cookie-consent";
export const DEFAULT_MAX_AGE_DAYS = 182;
/** Where records wait when the endpoint of the site cannot be reached. */
export const outboxKey = (storageKey: string): string => `${storageKey}-outbox`;
const DAY = 86400000;

export const pairOf = (category: Category, vendor?: string): string => `${category}:${vendor ?? ""}`;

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
      try {
        adapter.set(value);
        if (adapter.get() !== value) broken = true;
      } catch {
        broken = true;
      }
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
