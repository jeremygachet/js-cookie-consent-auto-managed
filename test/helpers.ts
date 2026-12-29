import { vi } from "vitest";
import { createConsent } from "../src/core/consent.js";
import type { Consent, ConsentOptions } from "../src/core/types.js";

let live: Consent[] = [];

export function make(options: ConsentOptions = {}): Consent {
  const c = createConsent(options);
  live.push(c);
  return c;
}

export function reset(): void {
  for (const c of live.reverse()) c.stop();
  live = [];
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]!.trim();
    for (const path of ["/", "/a", "/a/b"]) if (name) document.cookie = `${name}=; max-age=0; path=${path}`;
  }
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.innerHTML = "<head></head><body></body>";
  vi.restoreAllMocks();
}

export const quiet = () => vi.spyOn(console, "warn").mockImplementation(() => {});
export const has = (name: string) => document.cookie.split("; ").some((c) => c.startsWith(name + "="));
