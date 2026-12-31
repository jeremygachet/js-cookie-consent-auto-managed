import type { IncomingMessage, ServerResponse } from "node:http";
import { cookieNames, deleteCookie, parseCookieWrite } from "./core/cookies.js";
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
function extract(headers: object): { rest: unknown; cookies: string[] } {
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
  const kept = Object.entries(headers).filter(([name, value]) => !isCookie(name) || (take(value), false));
  return { rest: Object.fromEntries(kept), cookies };
}

/** Characters of deletions in one response. Proxies such as nginx refuse a response whose headers are over 4 kB. */
const MAX_DELETIONS = 2000;
/** Unknown names reported on the console. Visitors can send any name, so the list has to end. */
const MAX_WARNINGS = 100;

/** Host name of a request, without the port. An address in brackets has no parent domain, so its exact form is irrelevant. */
const hostnameOf = (req: IncomingMessage): string =>
  // HTTP/2 names the host `:authority`.
  String(req.headers.host ?? req.headers[":authority"] ?? "").replace(/:\d+$/, "");

/**
 * Express/Connect middleware that filters outgoing `Set-Cookie`, HttpOnly included, and expires the refused cookies that
 * the browser sends back, on the path `/` of the host and its parent domains.
 * Mount it before anything that sets cookies.
 */
export function consentMiddleware(options: MiddlewareOptions) {
  const { registry, storageKey = DEFAULT_KEY, mode, now = Date.now, onBlocked } = options;
  const rules = new Registry(registry, storageKey);
  const warned = new Set<string>();
  let turn = 0;

  /**
   * Headers that expire refused cookies, for as many names as one response can carry. Each response starts further in
   * the list, so that cookies that cannot be deleted from here do not hold back the others.
   */
  function deletions(names: string[], hostname: string): string[] {
    const headers: string[] = [];
    const start = turn;
    let size = 0;
    for (let i = 0; i < names.length; i++) {
      const own: string[] = [];
      deleteCookie(names[(start + i) % names.length]!, (cookie) => own.push(cookie), hostname, "/");
      size += own.join("").length;
      if (i > 0 && size > MAX_DELETIONS) break;
      headers.push(...own);
      if (names.length > 1) turn = (start + i + 1) % names.length;
    }
    return headers;
  }

  return function cookieConsent(req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void): void {
    const consent = parseConsent(req.headers.cookie, options);
    const writeHead = res.writeHead as (...args: unknown[]) => ServerResponse;
    res.writeHead = function (this: ServerResponse, ...args: unknown[]) {
      // The status message is optional, and may also be given as `undefined`.
      const at = args[1] && typeof args[1] === "object" ? 1 : 2;
      const given = args[at];
      if (given && typeof given === "object") {
        const { rest, cookies } = extract(given);
        args[at] = rest;
        if (cookies.length) res.setHeader("Set-Cookie", cookies);
      }
      const headers = ([] as string[]).concat((res.getHeader("Set-Cookie") as string | string[] | undefined) ?? []);
      // What the browser still holds although it is refused: only a response can expire an HttpOnly cookie.
      const held = filter(cookieNames(req.headers.cookie ?? "").map((name) => `${name}=`), rules, consent, mode === "observe", now());
      if (headers.length || held.blocked.length || held.unknown.length) {
        const result = filter(headers, rules, consent, mode === "observe", now());
        result.allowed.push(...deletions(held.blocked, hostnameOf(req)));
        result.blocked = [...new Set([...result.blocked, ...held.blocked])];
        result.unknown = [...new Set([...result.unknown, ...held.unknown])];
        if (result.allowed.length) res.setHeader("Set-Cookie", result.allowed);
        else res.removeHeader("Set-Cookie");
        for (const name of result.unknown) {
          if (warned.has(name) || warned.size >= MAX_WARNINGS) continue;
          warned.add(name);
          console.warn(`[cookie-consent] unknown cookie "${name}" seen by the server. Declare it in \`registry\`.`);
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
