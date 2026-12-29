import { beforeEach, describe, expect, it } from "vitest";
import type { ConsentRecord } from "../src/core/types.js";
import { createStore, isAllowed, pairOf, parseRecord, resolveStorage } from "../src/core/record.js";

const DAY = 86400000;
const rec: ConsentRecord = { v: 1, at: 1000 * DAY, choices: { analytics: true }, covered: ["analytics:Google"] };

describe("parseRecord", () => {
  const parse = (raw: string | null, now = 1001 * DAY) => parseRecord(raw, now, 182);
  it("reads a valid record", () => expect(parse(JSON.stringify(rec))).toEqual(rec));
  it("treats invalid or tampered content as no choice", () => {
    for (const raw of [null, "", "{", "[]", "null", JSON.stringify({ ...rec, v: 2 }), JSON.stringify({ ...rec, at: "x" }),
      JSON.stringify({ ...rec, choices: { analytics: "yes" } }), JSON.stringify({ ...rec, covered: [1] }),
      JSON.stringify({ ...rec, at: 5000 * DAY })]) expect(parse(raw)).toBeNull();
  });
  it("treats a choice made under another revision as no choice", () => {
    const at = (revision?: number) => JSON.stringify({ ...rec, revision });
    expect(parseRecord(at(), 1001 * DAY, 182, 2)).toBeNull();
    expect(parseRecord(at(2), 1001 * DAY, 182)).toBeNull();
    expect(parseRecord(at(2), 1001 * DAY, 182, 2)).not.toBeNull();
  });
  it("expires after maxAgeDays", () => {
    expect(parse(JSON.stringify(rec), (1000 + 182) * DAY - 1)).not.toBeNull();
    expect(parse(JSON.stringify(rec), (1000 + 182) * DAY + 1)).toBeNull();
  });
});

describe("isAllowed", () => {
  const c = (category: string, vendor?: string, exempt = false) => ({ category, vendor, exempt }) as never;
  it("needs both the category and the pair", () => {
    expect(isAllowed(c("analytics", "Google"), rec)).toBe(true);
    expect(isAllowed(c("analytics", "Other"), rec)).toBe(false);
    expect(isAllowed(c("marketing", "Google"), rec)).toBe(false);
    expect(isAllowed(c("analytics", "Google"), null)).toBe(false);
  });
  it("lets exempt entries through and never unclassified ones", () => {
    expect(isAllowed(c("necessary", undefined, true), null)).toBe(true);
    expect(isAllowed(c("unclassified"), { ...rec, covered: ["unclassified:"] })).toBe(false);
  });
  it("builds pairs", () => expect(pairOf("analytics")).toBe("analytics:"));
});

describe("store", () => {
  beforeEach(() => { localStorage.clear(); document.cookie = "cookie-consent=; max-age=0; path=/"; });
  it("round-trips through a cookie", () => {
    const s = createStore(resolveStorage("cookie", "cookie-consent", 182));
    s.set('{"a":"; ="}');
    expect(document.cookie).toContain("cookie-consent=%7B");
    expect(s.get()).toBe('{"a":"; ="}');
    s.remove();
    expect(s.get()).toBeNull();
  });
  it("round-trips through localStorage", () => {
    const s = createStore(resolveStorage("local", "k", 182));
    s.set("x");
    expect(localStorage.getItem("k")).toBe("x");
  });
  it("falls back to memory when storage throws", () => {
    const fail = () => { throw new Error("denied"); };
    const s = createStore({ get: fail, set: fail, remove: fail });
    s.set("x");
    expect(s.get()).toBe("x");
  });
  it("falls back to memory when storage silently drops writes", () => {
    const s = createStore({ get: () => null, set: () => {}, remove: () => {} });
    s.set("x");
    expect(s.get()).toBe("x");
  });
});

describe("removal", () => {
  it("removes the record from local storage", () => {
    const store = resolveStorage("local", "k", 1);
    store.set("v");
    store.remove();
    expect(localStorage.getItem("k")).toBeNull();
  });
  it("continues in memory when removal is refused", () => {
    let value: string | null = null;
    const store = createStore({ get: () => value, set: (v) => void (value = v), remove: () => { throw new Error("denied"); } });
    store.set("v");
    store.remove();
    expect(store.get()).toBeNull();
  });
});
