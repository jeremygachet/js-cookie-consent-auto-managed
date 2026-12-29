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
