/** Defects found by the second review, each reproduced before it was fixed. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { COMMAND_EVENT } from "../src/bridge.js";
import { createStore } from "../src/core/record.js";
import { Registry } from "../src/core/registry.js";
import type { Declaration } from "../src/core/types.js";
import { consentMiddleware } from "../src/server.js";
import { createCookieConsent } from "../src/setup.js";
import { make, quiet, reset } from "./helpers.js";

beforeEach(() => { reset(); quiet(); });
afterEach(() => { undo.splice(0).forEach((fn) => fn()); reset(); });

const undo: (() => void)[] = [];
const A: Declaration = { name: "a", category: "analytics", vendor: "A" };
const B: Declaration = { name: "b", category: "analytics", vendor: "B" };
const T: Declaration = { name: "t", category: "analytics", vendor: "T", hosts: ["tracker.test"] };

/** Starts the module with its banner, and opens the panel. */
function panel(registry: Declaration[]) {
  const consent = createCookieConsent({ registry }).start();
  undo.push(() => consent.stop());
  const root = document.querySelector("[data-consent-host]")!.shadowRoot!;
  return { consent, open: () => consent.open(), input: () => root.querySelector<HTMLInputElement>('input[data-category="analytics"]'), root };
}
const image = (url: string) => Object.assign(document.createElement("img"), { src: url });
const script = (attributes: string, content = "") => `<script type="text/plain" data-consent="analytics" ${attributes}>${content}</script>`;

it("never ticks a category for an entry without a vendor that was not offered", () => {
  const c = make({ registry: [A] }).start(); c.acceptAll(); c.stop();
  const p = panel([A, { name: "own", category: "analytics" }]); p.open();
  expect([p.consent.state.needsPrompt, p.input()!.checked]).toEqual([true, false]);
});

it("does not extend the exemption of one entry to the others of its vendor", () => {
  const exempt: Declaration = { name: "_pk_id*", category: "analytics", vendor: "Matomo", exempt: true };
  expect(make({ registry: [exempt] }).allows("analytics", "Matomo")).toBe(true);
  expect(make({ registry: [exempt, { name: "mtm_heat", category: "analytics", vendor: "Matomo" }] }).allows("analytics", "Matomo")).toBe(false);
});

it("removes the former record when a storage silently refuses the new one", () => {
  let value: string | null = null;
  const store = createStore({ get: () => value, set: (v) => { if (v.length < 5) value = v; }, remove: () => { value = null; } });
  store.set("old"); store.set("too long");
  expect([store.get(), value]).toEqual(["too long", null]);
});

it("keeps working after a resource fails to activate, and activates the next one", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  document.body.innerHTML = script('data-src="/bad.js"') + script("", "1") + '<img data-consent="analytics" data-src="/a.png">';
  const native = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src")!;
  Object.defineProperty(HTMLScriptElement.prototype, "src", { ...native, set() { throw new TypeError("Trusted Types"); } });
  undo.push(() => Object.defineProperty(HTMLScriptElement.prototype, "src", native));
  const c = make({ autoBlock: false }).start();
  c.acceptAll(); c.open();
  expect(c.state.open).toBe(true);
  expect(document.querySelectorAll("script")[1]!.type).toBe("");
  expect(document.querySelector("img")!.getAttribute("src")).toBe("/a.png");
  expect(error).toHaveBeenCalledTimes(1);
});

it.each(['nomodule data-src="/old.js"', 'data-type="text/partytown" data-src="/worker.js"'])("does not wait for a script the browser never loads: %s", (attributes) => {
  document.body.innerHTML = script(attributes) + script('data-src="/main.js"');
  make().start().acceptAll();
  expect(document.querySelectorAll("script")[1]!.getAttribute("src")).toBe("/main.js");
});

it("does not send the beacons refused earlier, but loads an image put back in the page", async () => {
  const c = make({ registry: [T] }).start();
  const beacon = image("https://tracker.test/p.gif");
  c.acceptAll();
  expect(beacon.hasAttribute("src")).toBe(false);
  document.body.append(beacon);
  await vi.waitFor(() => expect(beacon.getAttribute("src")).toBe("https://tracker.test/p.gif"));
});

it("forgets the oldest detached images, never those of the page", async () => {
  const c = make({ registry: [T] }).start();
  const shown = document.createElement("img"); document.body.append(shown); shown.src = "https://tracker.test/shown.gif";
  const all = Array.from({ length: 120 }, (_, i) => image(`https://tracker.test/${i}.gif`));
  c.acceptAll();
  expect(shown.hasAttribute("src")).toBe(true);
  document.body.append(...all);
  await vi.waitFor(() => expect(all[119]!.hasAttribute("src")).toBe(true));
  expect(all[0]!.hasAttribute("src")).toBe(false);
});

it("loads the second address given to the same iframe", async () => {
  document.body.innerHTML = '<iframe data-consent="marketing" data-src="https://example.org/1"></iframe>';
  make().start().acceptAll();
  const frame = document.querySelector("iframe")!;
  expect(frame.getAttribute("src")).toBe("https://example.org/1");
  frame.setAttribute("data-src", "https://example.org/2");
  await vi.waitFor(() => expect(frame.getAttribute("src")).toBe("https://example.org/2"));
});

it("does not accept a new vendor in a category left out of save()", () => {
  let c = make({ registry: [A] }).start(); c.acceptAll(); c.stop();
  c = make({ registry: [A, B, { name: "f", category: "functional" }] }).start(); c.save({ marketing: false });
  expect([c.allows("analytics", "A"), c.allows("analytics", "B"), c.state.needsPrompt]).toEqual([true, false, true]);
});

it("ignores a command whose answers are not booleans", () => {
  const p = panel([A]); p.consent.acceptAll();
  document.dispatchEvent(new CustomEvent(COMMAND_EVENT, { detail: '{"action":"save","choices":{"analytics":"false"}}' }));
  expect([p.consent.state.status, p.consent.state.choices.analytics]).toEqual(["decided", true]);
});

it("shows a script that needs consent although the cookie of its vendor is exempt", () => {
  const p = panel([{ name: "_pk_*", category: "analytics", vendor: "Matomo", exempt: true }]);
  image("https://x.matomo.cloud/p.gif"); p.open();
  expect(p.input()!.checked).toBe(false);
  expect(p.root.textContent).toContain("x.matomo.cloud");
});

it("spreads deletions over several responses, so that no response header gets too big", () => {
  const names = Array.from({ length: 30 }, (_, i) => `refused_${i}`);
  const middleware = consentMiddleware({ registry: [] });
  const respond = () => {
    let sent: string[] = [];
    const res = { setHeader: (_: string, value: string[]) => (sent = value), getHeader: () => undefined, writeHead: () => {} };
    middleware({ headers: { host: "www.shop.example.com", cookie: names.map((n) => `${n}=1`).join("; ") } } as never, res as never, () => {});
    (res.writeHead as (status: number) => void)(200);
    return sent;
  };
  const deleted = new Set<string>();
  for (let i = 0; i < 10; i++) {
    const sent = respond();
    expect(sent.join("").length).toBeLessThan(2500);
    for (const header of sent) deleted.add(header.split("=")[0]!);
  }
  expect(deleted.size).toBe(30);
});

it("does not let visitors fill the memory or the log of a server with made-up names", () => {
  const warn = quiet(); warn.mockClear();
  const middleware = consentMiddleware({ registry: [] });
  for (let i = 0; i < 300; i++) {
    const res = { setHeader() {}, getHeader: () => undefined, writeHead() {} };
    middleware({ headers: { cookie: `made_up_${i}=1` } } as never, res as never, () => {});
    (res.writeHead as (status: number) => void)(200);
  }
  expect(warn).toHaveBeenCalledTimes(100);
});

it("remembers classifications until a declaration is added, without growing for ever", () => {
  const registry = new Registry([], "k");
  const first = registry.classify("a", "cookie");
  expect(registry.classify("a", "cookie")).toBe(first);
  for (let i = 0; i < 1000; i++) registry.classify(`n${i}`, "cookie");
  expect(registry.classify("a", "cookie")).not.toBe(first);
  registry.add([A]);
  expect(registry.classify("a", "cookie").vendor).toBe("A");
});
