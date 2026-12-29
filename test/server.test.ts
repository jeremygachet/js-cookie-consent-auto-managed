// @vitest-environment node
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { consentMiddleware, filterSetCookie, parseConsent } from "../src/server.js";

const registry = [
  { name: "sid", category: "necessary" as const },
  { name: "ab", category: "analytics" as const, vendor: "AB" },
];
const record = { v: 1 as const, at: Date.now(), choices: { analytics: true }, covered: ["analytics:AB"] };
const cookie = `cookie-consent=${encodeURIComponent(JSON.stringify(record))}`;

describe("parseConsent", () => {
  it("reads the record from a Cookie header", () => {
    expect(parseConsent(`a=1; ${cookie}`)).toEqual(record);
    expect(parseConsent("a=1")).toBeNull();
    expect(parseConsent(undefined)).toBeNull();
    expect(parseConsent("cookie-consent=%E0%A4%A")).toBeNull();
  });
});

describe("filterSetCookie", () => {
  const headers = ["sid=S3CRET; HttpOnly", "ab=S3CRET", "zz=S3CRET", "cookie-consent=x", "old=; Max-Age=0"];
  it("keeps what is allowed and reports names only", () => {
    const out = filterSetCookie(headers, { registry, consent: null });
    expect(out.allowed).toEqual(["sid=S3CRET; HttpOnly", "cookie-consent=x", "old=; Max-Age=0"]);
    expect(out.blocked).toEqual(["ab", "zz"]);
    expect(out.unknown).toEqual(["zz"]);
    expect(JSON.stringify([out.blocked, out.unknown])).not.toContain("S3CRET");
    expect(filterSetCookie("ab=1", { registry, consent: record }).allowed).toEqual(["ab=1"]);
    expect(filterSetCookie(headers, { registry, consent: null, mode: "observe" }).allowed).toHaveLength(5);
  });
});

describe("consentMiddleware", () => {
  it("filters Set-Cookie whether set by setHeader or writeHead", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const middleware = consentMiddleware({ registry });
    const server = createServer((req, res) =>
      middleware(req, res, () => {
        if (req.url === "/head") res.writeHead(200, { "Set-Cookie": ["sid=1; HttpOnly", "ab=1"] });
        else if (req.url === "/flat") res.writeHead(200, "OK", ["Set-Cookie", "ab=1", "Set-Cookie", "sid=1"]);
        else if (req.url === "/only") res.setHeader("Set-Cookie", "zz=1");
        else res.setHeader("Set-Cookie", ["sid=1; HttpOnly", "ab=1", "zz=1"]);
        res.end("ok");
      }),
    );
    await new Promise<void>((r) => server.listen(0, r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const get = async (path: string, headers: Record<string, string> = {}) => (await fetch(base + path, { headers })).headers.getSetCookie();
    expect(await get("/")).toEqual(["sid=1; HttpOnly"]);
    expect(await get("/head")).toEqual(["sid=1; HttpOnly"]);
    expect(await get("/flat")).toEqual(["sid=1"]);
    expect(await get("/only")).toEqual([]);
    expect(await get("/", { cookie })).toEqual(["sid=1; HttpOnly", "ab=1"]);
    expect(warn).toHaveBeenCalledTimes(1);
    server.close();
    warn.mockRestore();
  });
});

describe("consentMiddleware, header forms", () => {
  /** Runs the middleware on a response that only records what it is given. */
  function respond(options: Partial<Parameters<typeof consentMiddleware>[0]>, ...args: unknown[]) {
    const headers = new Map<string, unknown>();
    const sent: unknown[][] = [];
    const res = {
      setHeader: (name: string, value: unknown) => headers.set(name, value),
      getHeader: (name: string) => headers.get(name),
      removeHeader: (name: string) => headers.delete(name),
      writeHead: (...rest: unknown[]) => sent.push(rest),
    };
    consentMiddleware({ registry, ...options })({ headers: {} } as never, res as never, () => {});
    (res.writeHead as (...rest: unknown[]) => void)(...args);
    return { cookies: headers.get("Set-Cookie"), args: sent[0] };
  }

  it("reads objects, lists of pairs and flat lists, and leaves the rest alone", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(respond({}, 200, { "set-cookie": ["sid=1", "ab=1"], a: "b" })).toEqual({ cookies: ["sid=1"], args: [200, { a: "b" }] });
    expect(respond({}, 200, "OK", [["Set-Cookie", "sid=1"], ["a", "b"]])).toEqual({ cookies: ["sid=1"], args: [200, "OK", [["a", "b"]]] });
    expect(respond({}, 200, ["Set-Cookie", "sid=1", "a", "b"])).toEqual({ cookies: ["sid=1"], args: [200, ["a", "b"]] });
    expect(respond({}, 200, { a: "b" })).toEqual({ cookies: undefined, args: [200, { a: "b" }] });
    expect(respond({}, 200, "OK", null)).toEqual({ cookies: undefined, args: [200, "OK", null] });
  });
  it("expires refused cookies on the host and its parent domains, over HTTP/2 too, or on the host alone", () => {
    const expire = (headers: object) => {
      const res = { cookies: undefined as unknown, setHeader: (_: string, value: unknown) => (res.cookies = value), getHeader: () => undefined, writeHead: () => {} };
      consentMiddleware({ registry })({ headers: { cookie: "ab=1; sid=1", ...headers } } as never, res as never, () => {});
      (res.writeHead as (status: number) => void)(200);
      return (res.cookies as string[]).map((c) => /domain=(.*)/.exec(c)?.[1]);
    };
    expect(expire({ host: "shop.example.com:3000" })).toEqual([undefined, ".shop.example.com", ".example.com"]);
    expect(expire({ ":authority": "example.com" })).toEqual([undefined, ".example.com"]);
    expect(expire({})).toEqual([undefined]);
  });
  it("survives a callback that throws", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const onBlocked = () => { throw new Error("site bug"); };
    expect(respond({ onBlocked }, 200, { "Set-Cookie": "ab=1" })).toEqual({ cookies: undefined, args: [200, {}] });
    expect(error).toHaveBeenCalledOnce();
  });
  it("accepts a response without cookies in filterSetCookie", () => {
    expect(filterSetCookie(undefined, { registry, consent: null })).toEqual({ allowed: [], blocked: [], unknown: [] });
  });
});
