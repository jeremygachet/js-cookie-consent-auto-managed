import { describe, expect, it } from "vitest";
import { analyze, exitCode, merge, type Found } from "../src/scan.js";

const found: Found[] = [
  { name: "sid", kind: "cookie", httpOnly: true, domain: "a.test" },
  { name: "_ga", kind: "cookie" },
  { name: "_ga_X1", kind: "cookie" },
  { name: "mystery", kind: "local" },
  { name: "cookie-consent", kind: "cookie" },
];
const file = { registry: [{ name: "sid", category: "necessary" as const }] };

describe("analyze", () => {
  it("marks unlisted entries and early consent violations", () => {
    const report = analyze(found, file.registry, {});
    expect(report.unlisted.map((i) => i.name)).toEqual(["_ga", "_ga_X1", "mystery"]);
    expect(report.violations.map((i) => i.name)).toEqual(["_ga", "_ga_X1"]);
    expect(exitCode(report.unlisted, report.violations)).toBe(1);
    const accepted = found.map((f) => ({ ...f, accepted: true }));
    expect(analyze(accepted, file.registry).violations).toEqual([]);
    expect(analyze([...accepted, found[1]!], file.registry).violations.map((i) => i.name)).toEqual(["_ga"]);
    expect(exitCode([], [])).toBe(0);
  });
});

describe("merge", () => {
  it("adds recognised entries to registry and unknown ones to toReview only", () => {
    const report = analyze(found, file.registry, {});
    const out = merge(file, report);
    expect(out.registry.map((d) => [d.name, d.category])).toEqual([["sid", "necessary"], ["_ga", "analytics"], ["_ga_*", "analytics"]]);
    expect(out.toReview.map((r) => r.name)).toEqual(["mystery"]);
    expect(merge(out, analyze(found, out.registry, {}))).toEqual(out);
  });
  it("merges kinds of one vendor pattern into one declaration", () => {
    const out = merge({ registry: [] }, analyze([{ name: "ajs_user_id", kind: "cookie" }, { name: "ajs_user_id", kind: "local" }], [], {}));
    expect(out.registry).toHaveLength(1);
    expect(out.registry[0]!.kind).toEqual(["cookie", "local"]);
  });
});

describe("details", () => {
  it("counts a name once per kind and suggests a category from the host that set it", () => {
    const report = analyze(
      [
        { name: "zz", kind: "cookie", domain: ".doubleclick.net" },
        { name: "zz", kind: "cookie", domain: ".doubleclick.net" },
        { name: "yy", kind: "local" },
      ],
      [],
      {},
    );
    expect(report.items.map((i) => [i.name, i.suggestion])).toEqual([["zz", "marketing"], ["yy", undefined]]);
    expect(merge({ registry: [] }, report).toReview).toEqual([
      { name: "zz", kind: "cookie", domain: ".doubleclick.net", suggestion: "marketing" },
      { name: "yy", kind: "local" },
    ]);
  });
  it("keeps every kind a recognised entry was seen in", () => {
    const seen = (name: string, kind: Found["kind"]): Found => ({ name, kind });
    const all = analyze([seen("_hjSessionUser_1", "cookie"), seen("_hjSessionUser_1", "local"), seen("_hjSessionUser_2", "local")], [], {});
    expect(merge({ registry: [] }, all).registry.map((d) => d.kind)).toEqual([["cookie", "local"]]);
    const local = analyze([seen("_hjSessionUser_1", "local")], [], {});
    expect(merge({ registry: [] }, local).registry[0]).toMatchObject({ kind: "local", category: "analytics" });
  });
});
