/** Situations that cross several parts of the module, each found by a review. */
import { createServer, type IncomingMessage, request, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { consentMiddleware, filterSetCookie } from "../src/server.js";
import { createCookieConsent } from "../src/setup.js";
import { has, make, quiet, reset } from "./helpers.js";

beforeEach(() => { reset(); quiet(); });
afterEach(reset);
const img = (h: string) => { new Image().src = `https://${h}/x`; };

it("asks once per vendor, whatever the page it was met on", () => {
  let c = make().start(); img("www.youtube.com"); c.acceptAll(); expect(c.state.needsPrompt).toBe(false); c.stop();
  c = make().start(); img("player.vimeo.com"); expect(c.state.needsPrompt).toBe(true); c.acceptAll(); c.stop();
  c = make().start(); img("www.youtube.com"); expect(c.state.needsPrompt).toBe(false);
});
it("leaves a refused category refused when \"Accept all\" did not show it", () => {
  const c = make().start(); img("www.youtube.com"); c.refuseAll(); expect(c.state.choices).toEqual({ marketing: false }); c.stop();
  const d = createCookieConsent({}).start(); img("player.vimeo.com");
  const s = document.querySelector("[data-consent-host]")!.shadowRoot!;
  const fn = vi.fn(); d.whenAllowed("marketing", fn);
  s.querySelector<HTMLButtonElement>('[part~="accept"]')!.click();
  const ch = d.state.choices; const calls = fn.mock.calls.length; d.stop();
  expect([ch.marketing, calls]).toEqual([false, 0]);
});
it("leaves the switch off when a new vendor joins an accepted category", () => {
  const c = make({ registry: [{ name: "a", category: "analytics", vendor: "A" }] }).start(); c.acceptAll(); c.stop();
  const d = createCookieConsent({ registry: [{ name: "a", category: "analytics", vendor: "A" }, { name: "b", category: "analytics", vendor: "B" }] }).start();
  expect(d.state.needsPrompt).toBe(true); d.open();
  const s = document.querySelector("[data-consent-host]")!.shadowRoot!; const checked = s.querySelector("input")!.checked;
  s.querySelector<HTMLButtonElement>('[part~="save"]')!.click(); const b = d.allows("analytics", "B"); d.stop();
  expect([checked, b]).toEqual([false, false]);
});
it("a date the browser ignores is not a deletion", () => {
  make().start(); document.cookie = "track=1; expires=0"; expect(has("track")).toBe(false);
});
it("filters a cookie whose Expires is not a date", () => {
  const r = filterSetCookie(["t=1; Expires=0; HttpOnly", "u=1; Expires=-1; HttpOnly"], { registry: [], consent: null });
  expect(r.allowed).toEqual([]);
});
it("deletes names that only look prefixed, without HTTPS", () => { document.cookie = "__utma=1; path=/"; make().start(); expect(has("__utma")).toBe(false); });
it("keeps and sends a withdrawal when local storage is full", async () => {
  const f = vi.fn(async () => new Response(null, { status: 204 })); vi.stubGlobal("fetch", f);
  const o = { endpoint: "/c", registry: [{ name: "fill*", kind: "local" as const, category: "necessary" as const }, { name: "a", category: "analytics" as const }] };
  let c = make(o).start(); c.acceptAll(); await new Promise(r => setTimeout(r, 20)); expect(f).toHaveBeenCalledTimes(1);
  let n = 5e6; let i = 0; while (n >= 1) { try { localStorage.setItem("fill" + String(i++).padStart(3,"0"), "x".repeat(n)); } catch { n = Math.floor(n / 2); } }
  c.refuseAll(); await new Promise(r => setTimeout(r, 20)); expect(c.state.choices).toEqual({ analytics: false }); c.stop();
  const posts = f.mock.calls.length; c = make(o).start(); vi.unstubAllGlobals();
  expect([c.state.choices, posts]).toEqual([{ analytics: false }, 2]);
});
it("reports a transform that throws", async () => {
  const e = vi.spyOn(console, "error").mockImplementation(() => {});
  const c = make({ endpoint: { url: "/c", transform() { throw new Error("x"); } }, registry: [{ name: "a", category: "analytics" }] }).start();
  c.acceptAll(); await new Promise(r => setTimeout(r, 20)); expect(e).toHaveBeenCalled();
});
it("reports third-party hosts in observe mode", () => {
  const c = make({ mode: "observe" }).start(); img("www.youtube.com"); expect(c.state.entries.some(e => e.kind === "resource")).toBe(true);
});
const get = (h: (req: IncomingMessage, res: ServerResponse) => void, cookie = "") => new Promise<string[] | undefined>((ok) => { const s = createServer(h).listen(0, () => request({ port: (s.address() as AddressInfo).port, headers: { cookie } }, (r) => { r.resume(); s.close(); ok(r.headers["set-cookie"]); }).end()); });
it("filters headers given after an undefined status message", async () => {
  const m = consentMiddleware({ registry: [] });
  expect(await get((q, s) => m(q, s, () => { s.writeHead(200, undefined, { "Set-Cookie": "track=1; HttpOnly" }); s.end(); }))).toBeUndefined();
});
it("expires a refused cookie the browser sends back", async () => {
  const m = consentMiddleware({ registry: [{ name: "aid", category: "analytics" }] });
  expect(await get((q, s) => m(q, s, () => s.end()), "aid=1; cookie-consent=x")).toEqual(["aid=; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/"]);
});
