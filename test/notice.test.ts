import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "../src/core/sha256.js";
import type { ConsentRecord, Declaration } from "../src/core/types.js";
import { createCookieConsent, type CookieConsentOptions } from "../src/setup.js";
import { notices } from "../src/ui/notice.js";
import { make, quiet, reset } from "./helpers.js";

const registry: Declaration[] = [
  { name: "sid", category: "necessary", purpose: { en: "Session", fr: "Votre session" } },
  { name: "a*", kind: ["cookie", "local"], category: "analytics", vendor: "A", duration: "1 day" },
];
const undo: (() => void)[] = [];
beforeEach(() => { reset(); quiet(); });
afterEach(() => { undo.splice(0).forEach((fn) => fn()); reset(); });

/** The record made by "accept all" on a page with this configuration. */
function choose(options: CookieConsentOptions, before = () => {}): ConsentRecord {
  const onConsent = vi.fn();
  const c = createCookieConsent({ ...options, onConsent }).start();
  undo.push(() => c.stop());
  before();
  c.acceptAll();
  return onConsent.mock.lastCall![0];
}

it.each(["", "abc", "é€😀", "x".repeat(55), "x".repeat(56), "x".repeat(64), "y".repeat(5000)])("computes a standard SHA-256 (%#)", (text) => {
  expect(sha256(text)).toBe(createHash("sha256").update(text).digest("hex"));
});

describe("the proof of consent", () => {
  it("names the language and the text the visitor was shown", () => {
    const options: CookieConsentOptions = { registry, banner: { lang: "fr", privacyUrl: "/privacy", texts: { accept: "D’accord" } } };
    const { notice } = choose(options);
    const [published, ...others] = notices(options);
    expect(others).toEqual([]);
    expect(notice).toEqual({ lang: "fr", hash: published!.hash });
    expect(published!.hash).toBe(sha256(published!.text));
    for (const words of ["D’accord", "Tout refuser", "/privacy", "Votre session", "analytics | a* | A |  | 1 day"]) expect(published!.text).toContain(words);
    expect(published!.text.match(/a\* \| A/g)).toHaveLength(1);
    expect(published!.text).not.toMatch(/undefined|null/);
  });

  it("does not depend on what the browser of the visitor contains", () => {
    document.documentElement.lang = "de";
    const { notice } = choose({ registry }, () => { document.cookie = "stranger=1"; document.cookie = "sid=1"; document.cookie = "_ga=1"; });
    expect(notice).toEqual({ lang: "de", hash: notices({ registry }).find((n) => n.lang === "de")!.hash });
  });

  it("lists one text per built-in language, all different, and none without an interface", () => {
    const all = notices({ registry });
    expect(all.map((n) => n.lang)).toEqual(["en", "fr", "de", "es", "it"]);
    expect(new Set(all.map((n) => n.hash)).size).toBe(5);
    expect(notices({ registry, banner: false })).toEqual([]);
    expect(notices()).toHaveLength(5);
  });

  it("changes with the words, the vendors and the purposes", () => {
    const hash = (o: CookieConsentOptions) => notices({ ...o, banner: { ...o.banner, lang: "en" } })[0]!.hash;
    const base = hash({ registry });
    expect(hash({ registry })).toBe(base);
    expect(hash({ registry, banner: { texts: { message: "Hi" } } })).not.toBe(base);
    expect(hash({ registry: registry.slice(1) })).not.toBe(base);
  });

  it("takes the text of an interface of your own, and leaves the record alone without one", () => {
    const onConsent = vi.fn();
    const c = make({ registry, onConsent }).start();
    c.refuseAll();
    expect(onConsent.mock.lastCall![0]).not.toHaveProperty("notice");
    c.setNotice(() => ({ lang: "pt", text: "Aceita?" }));
    c.acceptAll();
    expect(onConsent.mock.lastCall![0].notice).toEqual({ lang: "pt", hash: sha256("Aceita?") });
    c.setNotice();
    c.refuseAll();
    expect(onConsent.mock.lastCall![0]).not.toHaveProperty("notice");
  });

  it("records the choice even if the text cannot be read", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const onConsent = vi.fn();
    const c = make({ registry, onConsent }).start();
    c.setNotice(() => { throw new Error("boom"); });
    c.acceptAll();
    expect(onConsent.mock.lastCall![0].choices).toEqual({ analytics: true });
    expect(error).toHaveBeenCalled();
  });

  it("stays out of a record that never leaves the device", () => {
    const c = createCookieConsent({ registry }).start();
    undo.push(() => c.stop());
    c.acceptAll();
    expect(JSON.parse(localStorage.getItem("cookie-consent")!)).not.toHaveProperty("notice");
  });
});
