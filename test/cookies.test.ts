import { describe, expect, it } from "vitest";
import { cookieAttributes, cookieNames, deleteCookie, deletionTargets, parseCookieDate, parseCookieWrite } from "../src/core/cookies.js";

const NOW = Date.parse("2026-01-01T00:00:00Z");

describe("parseCookieWrite", () => {
  const p = (s: string) => parseCookieWrite(s, NOW);
  it("extracts the name only", () => {
    expect(p(" a = secret ; path=/")).toEqual({ name: "a", deletion: false });
    expect(JSON.stringify(p("a=secret"))).not.toContain("secret");
  });
  it("has no name without =", () => expect(p("justavalue").name).toBe(""));
  it.each(["a=; max-age=0", "a=1; Max-Age=-1", "a=1; expires=Thu, 01 Jan 1970 00:00:00 GMT"])("sees a deletion: %s", (s) => expect(p(s).deletion).toBe(true));
  it("lets max-age win over expires", () => expect(p("a=1; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=60").deletion).toBe(false));
  it("keeps future expiry as a write", () => expect(p("a=1; expires=Fri, 01 Jan 2100 00:00:00 GMT").deletion).toBe(false));
});

describe("cookie helpers", () => {
  it("lists names", () => expect(cookieNames("a=1; b=2=3; nameless")).toEqual(["a", "b"]));
  it("tries no domain and each parent, with each parent path", () => {
    const { domains, paths } = deletionTargets("a.b.c", "/x/y/z");
    expect(domains).toEqual(["", ".a.b.c", ".b.c"]);
    expect(paths).toEqual(["/", "/x", "/x/", "/x/y", "/x/y/", "/x/y/z"]);
  });
  it("skips domains for IPs and localhost", () => {
    expect(deletionTargets("127.0.0.1", "/").domains).toEqual([""]);
    expect(deletionTargets("localhost", "/").domains).toEqual([""]);
  });
  it("builds Lax, path=/ attributes, Secure on https", () => {
    expect(cookieAttributes(60, false)).toBe("; max-age=60; path=/; SameSite=Lax");
    expect(cookieAttributes(60, true)).toContain("; Secure");
  });
});

describe("prefixed names", () => {
  it("deletes them with Secure, which browsers require", () => {
    const written: string[] = [];
    deleteCookie("__Host-a", (c) => written.push(c), "localhost", "/");
    expect(written.length).toBeGreaterThan(0);
    expect(written.every((c) => c.endsWith("; Secure"))).toBe(true);
  });
});

describe("parseCookieDate", () => {
  const at = Date.UTC(1994, 10, 6, 8, 49, 37);
  it.each(["Sun, 06 Nov 1994 08:49:37 GMT", "Sunday, 06-Nov-94 08:49:37 GMT", "Sun Nov  6 08:49:37 1994", "Sun Nov 06 1994 08:49:37 GMT+0000"])(
    "reads %s", (value) => expect(parseCookieDate(value)).toBe(at));
  it("reads two-digit years of this century", () => {
    expect(parseCookieDate("06 Nov 30 08:49:37")).toBe(Date.UTC(2030, 10, 6, 8, 49, 37));
  });
  it.each(["", "0", "-1", "1970-01-01T00:00:00Z", "Nov 08:49:37", "32 Nov 1994 08:49:37", "0 Nov 1994 08:49:37", "6 Nov 1500 08:49:37", "6 Nov 1994 24:49:37", "6 Nov 1994 08:60:37", "6 Nov 1994 08:49:60"])(
    "ignores %j, as browsers do", (value) => expect(parseCookieDate(value)).toBeUndefined());
});
