import { describe, expect, it } from "vitest";
import { hostMatches, nameMatches } from "../src/core/match.js";

describe("nameMatches", () => {
  it("is exact without a wildcard", () => {
    expect(nameMatches("_ga", "_ga")).toBe(true);
    expect(nameMatches("_ga", "_gat")).toBe(false);
  });
  it("supports * anywhere and escapes regex characters", () => {
    expect(nameMatches("_ga_*", "_ga_ABC")).toBe(true);
    expect(nameMatches("_*_session", "_shop_session")).toBe(true);
    expect(nameMatches("a.b*", "aXb1")).toBe(false);
  });
});

describe("hostMatches", () => {
  it("matches the domain and its subdomains only", () => {
    expect(hostMatches("example.com", "example.com")).toBe(true);
    expect(hostMatches("cdn.Example.com.", "example.com")).toBe(true);
    expect(hostMatches("notexample.com", "example.com")).toBe(false);
    expect(hostMatches("example.com.evil.net", "example.com")).toBe(false);
    expect(hostMatches("anything", "")).toBe(false);
  });
});
