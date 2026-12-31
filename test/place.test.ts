import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createCookieConsent, type CookieConsentOptions } from "../src/setup.js";
import type { Declaration } from "../src/core/types.js";
import { quiet, reset } from "./helpers.js";

const A: Declaration = { name: "a", category: "analytics", vendor: "A" };
const undo: (() => void)[] = [];
beforeEach(() => { reset(); quiet(); document.body.innerHTML = "<a href='#x'>first link</a><p>page</p>"; });
afterEach(() => { undo.splice(0).forEach((fn) => fn()); reset(); });

function start(options: CookieConsentOptions = {}) {
  const c = createCookieConsent({ registry: [A], ...options }).start();
  undo.push(() => c.stop());
  return c;
}
const host = () => document.querySelector("[data-consent-host]")!;
const isFirst = () => document.body.firstElementChild === host();
const isLast = () => document.body.lastElementChild === host();

it("puts a banner that asks before the page, for the keyboard, and does not take the focus", () => {
  start();
  expect(isFirst()).toBe(true);
  expect(document.activeElement).toBe(document.body);
});

it("leaves the permanent button after the page once the visitor has answered", () => {
  start().acceptAll();
  expect(isFirst()).toBe(true); // not moved under the hands of the visitor
  undo.splice(0).forEach((fn) => fn());
  start();
  expect(isLast()).toBe(true);
});

it("comes back before the page when there is something new to ask", () => {
  start().acceptAll();
  undo.splice(0).forEach((fn) => fn());
  const c = start();
  c.declare([{ name: "b", category: "marketing", vendor: "B" }]);
  expect(isFirst()).toBe(true);
});

it("does not move while the focus is inside", () => {
  start().acceptAll();
  undo.splice(0).forEach((fn) => fn());
  const c = start();
  host().shadowRoot!.querySelector<HTMLElement>('[part~="floating-button"]')!.focus();
  c.declare([{ name: "b", category: "marketing", vendor: "B" }]);
  expect(isLast()).toBe(true);
});

it("goes back to the right place when the body is replaced", async () => {
  start();
  const body = document.createElement("body");
  body.innerHTML = "<p>next page</p>";
  document.body.replaceWith(body);
  await vi.waitFor(() => expect(isFirst()).toBe(true));
});

it("can stay at the end of the page", () => {
  start({ banner: { place: "end" } });
  expect(isLast()).toBe(true);
});
