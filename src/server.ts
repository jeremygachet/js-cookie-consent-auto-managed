import type { IncomingMessage, ServerResponse } from "node:http";
import { parseCookieWrite } from "./core/cookies.js";
import { DEFAULT_KEY, DEFAULT_MAX_AGE_DAYS, decodeCookieValue, isAllowed, parseRecord } from "./core/record.js";
import { Registry } from "./core/registry.js";
import type { ConsentRecord, Declaration } from "./core/types.js";

export type { ConsentRecord, Declaration } from "./core/types.js";

/** How the browser side stores the choice. Use the same values there. */
export interface ParseOptions {
  storageKey?: string;
  maxAgeDays?: number;
  /** Same value as in the browser. Default: 1. */
  revision?: number;
  now?: () => number;
}

/** Options of {@link filterSetCookie}. */
export interface FilterOptions {
  registry: Declaration[];
  consent: ConsentRecord | null;
  storageKey?: string;
  mode?: "enforce" | "observe";
  now?: () => number;
}

/** Result of a filter. `allowed` holds headers; the two others only hold names. */
export interface FilterResult {
  /** `Set-Cookie` headers to send. */
  allowed: string[];
  /** Names only, never values. */
  blocked: string[];
  unknown: string[];
}

/** Options of {@link consentMiddleware}. */
export interface MiddlewareOptions extends ParseOptions {
  registry: Declaration[];
  mode?: "enforce" | "observe";
  onBlocked?: (result: { blocked: string[]; unknown: string[] }) => void;
}

/** The visitor's choice from a `Cookie` request header. Needs `storage: "cookie"` in the browser. */
export function parseConsent(cookieHeader: string | undefined | null, options: ParseOptions = {}): ConsentRecord | null {
  const { storageKey = DEFAULT_KEY, maxAgeDays = DEFAULT_MAX_AGE_DAYS, revision, now = Date.now } = options;
  return parseRecord(decodeCookieValue(cookieHeader ?? "", storageKey), now(), maxAgeDays, revision);
}

/** Sorts headers. The cookie of the module and deletions always pass. */
function filter(headers: string[], registry: Registry, consent: ConsentRecord | null, observe: boolean, now: number): FilterResult {
  const result: FilterResult = { allowed: [], blocked: [], unknown: [] };
  for (const header of headers) {
    const { name, deletion } = parseCookieWrite(header, now);
    if (deletion) {
      result.allowed.push(header);
      continue;
    }
    const c = registry.classify(name, "cookie");
    if (c.source === "unknown") result.unknown.push(name);
    if (observe || isAllowed(c, consent)) result.allowed.push(header);
    else result.blocked.push(name);
  }
  return result;
}

/** Filters `Set-Cookie` headers according to the choice of the visitor. For servers without Express-like middleware. */
export function filterSetCookie(setCookieHeaders: string | string[] | undefined, options: FilterOptions): FilterResult {
  const { registry, consent, storageKey = DEFAULT_KEY, mode, now = Date.now } = options;
  const headers = ([] as string[]).concat(setCookieHeaders ?? []);
  return filter(headers, new Registry(registry, storageKey), consent, mode === "observe", now());
}

/** Takes `Set-Cookie` out of the headers argument of `writeHead`, in any of its forms. */
function extract(headers: unknown): { rest: unknown; cookies: string[] } {
  const cookies: string[] = [];
  const isCookie = (name: unknown) => String(name).toLowerCase() === "set-cookie";
  const take = (value: unknown) => cookies.push(...([] as string[]).concat(value as string | string[]));
  if (Array.isArray(headers)) {
    const pairs: [unknown, unknown][] = Array.isArray(headers[0])
      ? (headers as [unknown, unknown][])
      : headers.flatMap((v, i) => (i % 2 ? [] : [[v, headers[i + 1]] as [unknown, unknown]]));
    const kept = pairs.filter(([name, value]) => !isCookie(name) || (take(value), false));
    return { rest: Array.isArray(headers[0]) ? kept : kept.flat(), cookies };
  }
  if (headers && typeof headers === "object") {
    const kept = Object.entries(headers).filter(([name, value]) => !isCookie(name) || (take(value), false));
    return { rest: Object.fromEntries(kept), cookies };
  }
  return { rest: headers, cookies };
}

/**
 * Express/Connect middleware that filters outgoing `Set-Cookie`, HttpOnly included.
 * Mount it before anything that sets cookies.
 */
export function consentMiddleware(options: MiddlewareOptions) {
  const { registry, storageKey = DEFAULT_KEY, mode, now = Date.now, onBlocked } = options;
  const rules = new Registry(registry, storageKey);
  const warned = new Set<string>();

  return function cookieConsent(req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void): void {
    const consent = parseConsent(req.headers.cookie, options);
    const writeHead = res.writeHead as (...args: unknown[]) => ServerResponse;
    res.writeHead = function (this: ServerResponse, ...args: unknown[]) {
      const at = typeof args[1] === "string" ? 2 : 1;
      if (args[at]) {
        const { rest, cookies } = extract(args[at]);
        args[at] = rest;
        if (cookies.length) res.setHeader("Set-Cookie", cookies);
      }
      const header = res.getHeader("Set-Cookie");
      if (header !== undefined) {
        const result = filter(([] as string[]).concat(header as string | string[]), rules, consent, mode === "observe", now());
        if (result.allowed.length) res.setHeader("Set-Cookie", result.allowed);
        else res.removeHeader("Set-Cookie");
        for (const name of result.unknown) {
          if (warned.has(name)) continue;
          warned.add(name);
          console.warn(`[cookie-consent] unknown cookie "${name}" set by the server. Declare it in \`registry\`.`);
        }
        if (result.blocked.length || result.unknown.length) {
          try {
            onBlocked?.({ blocked: result.blocked, unknown: result.unknown });
          } catch (error) {
            console.error("[cookie-consent] a callback threw:", error);
          }
        }
      }
      return writeHead.apply(this, args);
    } as ServerResponse["writeHead"];
    next();
  };
}
