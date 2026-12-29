import { describe, expect, it, vi } from "vitest";
import { Registry, suggest } from "../src/core/registry.js";
import { signatures } from "../src/signatures.js";

const make = (decl = [] as ConstructorParameters<typeof Registry>[0], key = "cookie-consent") => new Registry(decl, key);

describe("Registry.classify", () => {
  it("lists an unknown name as unclassified, never exempt", () => {
    const c = make().classify("mystery", "cookie");
    expect(c).toMatchObject({ category: "unclassified", source: "unknown", exempt: false });
  });
  it("applies declaration > signature > unclassified", () => {
    const r = make([{ name: "_ga", category: "marketing", vendor: "Me" }]);
    expect(r.classify("_ga", "cookie")).toMatchObject({ category: "marketing", vendor: "Me", source: "declared" });
    expect(r.classify("_gid", "cookie")).toMatchObject({ category: "analytics", source: "signature" });
  });
  it("respects kind, default cookie", () => {
    const r = make([{ name: "pref", category: "functional" }, { name: "cart", kind: ["local", "session"], category: "necessary" }]);
    expect(r.classify("pref", "local").source).toBe("unknown");
    expect(r.classify("cart", "session").category).toBe("necessary");
  });
  it("prefers an exact declaration over a wildcard one", () => {
    const r = make([{ name: "x_*", category: "marketing" }, { name: "x_id", category: "analytics" }]);
    expect(r.classify("x_id", "cookie").category).toBe("analytics");
  });
  it("always treats the storage key as necessary", () => {
    const r = make([{ name: "*", kind: ["cookie", "local"], category: "marketing" }], "my-key");
    expect(r.classify("my-key", "cookie").category).toBe("necessary");
    expect(r.classify("my-key", "local").category).toBe("necessary");
  });
  it("refuses a pattern that would make everything necessary", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(make([{ name: "*", category: "necessary" }]).classify("x", "cookie").source).toBe("unknown");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
  it("lets the site describe the entry of the module, but not reclassify it", () => {
    expect(make([], "k").classify("k", "local")).toMatchObject({ purpose: { fr: "Mémorise vos choix sur les cookies" }, duration: { en: "182 days", fr: expect.stringMatching(/^182\sjours$/) } });
    const r = make([{ name: "k", category: "marketing", vendor: "Shop", purpose: "Choice", duration: "6 months" }], "k");
    expect(r.classify("k", "local")).toMatchObject({ category: "necessary", vendor: "Shop", purpose: "Choice", duration: "6 months" });
    expect(make([{ name: "k", category: "necessary", vendor: "Shop" }], "k").classify("k", "local")).toMatchObject({ vendor: "Shop", duration: { en: "182 days" } });
    expect(r.classify("k-outbox", "local").category).toBe("necessary");
  });
  it("honours exempt for analytics but ignores it for marketing, with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = make([{ name: "a", category: "analytics", exempt: true }, { name: "m", category: "marketing", exempt: true }]);
    expect(r.classify("a", "cookie").exempt).toBe(true);
    expect(r.classify("m", "cookie").exempt).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
  it("ignores a declaration with a category that cannot be declared", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = make([{ name: "q", category: "unclassified" as never }]);
    expect(r.classify("q", "cookie").source).toBe("unknown");
    warn.mockRestore();
  });
  it("resolves hosts by suffix, declarations first", () => {
    const r = make([{ name: "t", category: "functional", vendor: "Me", hosts: ["google-analytics.com"] }]);
    expect(r.byHost("www.google-analytics.com")).toMatchObject({ category: "functional", vendor: "Me" });
    expect(r.byHost("connect.facebook.net")).toMatchObject({ category: "marketing", vendor: "Meta" });
    expect(r.byHost("evilfacebook.net")).toBeUndefined();
  });
});

describe("signatures", () => {
  it("cover about forty vendors, in every language", () => {
    expect(new Set(signatures.map((s) => s.vendor)).size).toBeGreaterThanOrEqual(35);
    for (const s of signatures) expect(Object.values(s.purpose).filter(Boolean)).toHaveLength(5);
  });
  it.each([
    ["_pk_id.1.abc", "analytics"], ["_fbp", "marketing"], ["_hjSession_123", "analytics"], ["crisp-client/session/1", "functional"],
  ])("recognises %s", (name, category) => {
    expect(make().classify(name, "cookie")).toMatchObject({ category, exempt: false, source: "signature" });
  });
  it.each([
    "__stripe_mid", "__cf_bm", "XSRF-TOKEN", "connect.sid", "_shop_session", "__Secure-next-auth.session-token", "PHPSESSID",
  ])("only suggests that %s is necessary, until the site declares it", (name) => {
    expect(make().classify(name, "cookie")).toMatchObject({
      category: "unclassified",
      exempt: false,
      source: "unknown",
      suggestion: { category: "necessary" },
    });
    expect(make([{ name, category: "necessary" }]).classify(name, "cookie")).toMatchObject({ category: "necessary", exempt: true });
  });
});

describe("suggest", () => {
  it("only suggests", () => {
    expect(suggest("visitor_stats")?.category).toBe("analytics");
    expect(suggest("ad_click_id")?.category).toBe("marketing");
    expect(suggest("ui_theme")?.category).toBe("functional");
    expect(suggest("zzz")).toBeUndefined();
    expect(make().classify("visitor_stats", "cookie").category).toBe("unclassified");
  });
});

describe("overlapping signatures", () => {
  it("uses the most specific one, whatever the order", () => {
    const classify = (name: string) => new Registry([], "k").classify(name, "cookie");
    expect(classify("_hj_id").category).toBe("analytics");
    // Also matches `_*_session`, the longer pattern of a framework session.
    expect(classify("_hj_session")).toMatchObject({ category: "unclassified", suggestion: { category: "necessary" } });
  });
});
