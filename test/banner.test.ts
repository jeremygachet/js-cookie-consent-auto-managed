import { afterEach, describe, expect, it, vi } from "vitest";
import type { Declaration } from "../src/core/types.js";
import { mountBanner as mount, type Banner } from "../src/ui/banner.js";
import { make, quiet, reset } from "./helpers.js";

const banners: Banner[] = [];
const mountBanner: typeof mount = (...args) => { const b = mount(...args); banners.push(b); return b; };
afterEach(() => { banners.splice(0).forEach((b) => b.destroy()); reset(); });

const registry: Declaration[] = [
  { name: "sess", category: "necessary" },
  { name: "_ga", category: "analytics", vendor: "Google", purpose: { fr: "Mesure", en: "Measure" }, duration: "13 months" },
];
const root = () => document.querySelector("[data-consent-host]")!.shadowRoot!;
const q = <T extends Element = HTMLElement>(s: string) => root().querySelector<T & HTMLElement>(s)!;
const button = (part: string) => q<HTMLButtonElement>(`button[part~="${part}"]`);
const layer = () => q('[part="banner"]');
const panel = () => q('[role="dialog"]');
const closed = () => panel().parentElement!.hidden;
const setup = (options = {}, ui = {}) => {
  const consent = make({ registry, ...options }).start();
  return { consent, handle: mountBanner(consent, ui) };
};

describe("first layer", () => {
  it("shows refuse and accept with the same class, then hides after a choice", () => {
    const { consent } = setup({}, { privacyUrl: "/privacy" });
    expect(layer().hidden).toBe(false);
    expect(q("#" + layer().getAttribute("aria-labelledby")).textContent).toBe("Cookie consent");
    expect(button("refuse").className).toBe(button("accept").className);
    expect(button("refuse").textContent).toBe("Reject all");
    expect(q<HTMLAnchorElement>("a").getAttribute("href")).toBe("/privacy");
    button("accept").click();
    expect(consent.state.choices.analytics).toBe(true);
    expect(layer().hidden).toBe(true);
  });
  it("states the purposes asked for, and only those", () => {
    setup();
    const purposes = [...q('[part="purposes"]').children].map((li) => li.textContent);
    expect(purposes).toEqual(["Analytics: Measure how the site is used."]);
  });
  it("stays hidden when nothing needs consent", () => {
    mountBanner(make({}).start());
    expect(layer().hidden).toBe(true);
  });
  it("follows <html lang> and accepts text overrides", () => {
    document.documentElement.lang = "fr-FR";
    setup({}, { texts: { accept: "Oui à tout" } });
    expect(button("refuse").textContent).toBe("Tout refuser");
    expect(button("accept").textContent).toBe("Oui à tout");
    document.documentElement.removeAttribute("lang");
  });
  it("uses no style attribute, no <style> and renders site strings as text", () => {
    quiet();
    const { consent } = setup({ registry: [{ name: "x", category: "marketing", vendor: "<img src=1 onerror=alert(1)>" }] });
    consent.open();
    expect(root().querySelectorAll("style, [style], img")).toHaveLength(0);
    expect(panel().textContent).toContain("<img src=1");
  });
});

describe("panel", () => {
  it("has one unchecked switch per category with entries, and a table of entries", () => {
    quiet();
    const { consent } = setup();
    document.cookie = "mystery=1";
    button("customize").click();
    const boxes = root().querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect([...boxes].map((b) => [b.dataset.category, b.checked])).toEqual([["analytics", false]]);
    for (const text of ["Always active", "sess", "_ga", "Google", "Measure", "13 months", "mystery", "Blocked"]) {
      expect(panel().textContent).toContain(text);
    }
    boxes[0]!.click();
    button("save").click();
    expect(consent.state.choices).toEqual({ analytics: true });
    expect(closed()).toBe(true);
  });
  it("keeps a pending switch when a new entry appears, and shows one row per pattern", () => {
    quiet();
    setup({ registry: [{ name: "_g_*", category: "analytics" }] });
    button("customize").click();
    q<HTMLInputElement>("input").click();
    document.cookie = "_g_1=1";
    document.cookie = "other=1";
    expect(q<HTMLInputElement>("input").checked).toBe(true);
    expect(panel().textContent).not.toContain("_g_1");
  });
  it("closes on Escape without choosing and returns focus", () => {
    const opener = document.createElement("button");
    opener.setAttribute("data-consent-open", "");
    document.body.append(opener);
    const { consent } = setup();
    opener.focus();
    opener.click();
    expect(closed()).toBe(false);
    expect(panel().contains(root().activeElement)).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(closed()).toBe(true);
    expect(consent.state.status).toBe("undecided");
    expect(document.activeElement).toBe(opener);
  });
  it("traps focus", () => {
    setup();
    button("customize").click();
    const focusables = panel().querySelectorAll<HTMLElement>("button, input, a[href]");
    const last = focusables[focusables.length - 1]!;
    last.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(root().activeElement).toBe(focusables[0]);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }));
    expect(root().activeElement).toBe(last);
  });
});

describe("mounting", () => {
  it("offers a floating button on request", () => {
    const { consent } = setup({}, { floatingButton: true });
    expect(button("floating-button").hidden).toBe(true);
    consent.refuseAll();
    expect(button("floating-button").hidden).toBe(false);
    button("floating-button").click();
    expect(closed()).toBe(false);
  });
  it("mounts once, remounts after the body is replaced, and destroys", async () => {
    const { consent, handle } = setup();
    expect(mountBanner(consent)).toBe(handle);
    document.documentElement.replaceChild(document.createElement("body"), document.body);
    await vi.waitFor(() => expect(document.querySelectorAll("[data-consent-host]")).toHaveLength(1));
    handle.destroy();
    expect(document.querySelector("[data-consent-host]")).toBeNull();
    mountBanner(consent).destroy();
  });
});

describe("resource rows", () => {
  it("lists a held resource only when nothing else describes its vendor", () => {
    document.body.innerHTML =
      '<script type="text/plain" data-consent="analytics" data-consent-vendor="Google">1</script>' +
      '<script type="text/plain" data-consent="marketing" data-consent-vendor="Lonely" data-src="/own.js"></script>';
    const { consent } = setup();
    consent.open();
    const names = [...root().querySelectorAll("tbody td:first-child")].map((td) => td.textContent);
    expect(names).toEqual(["sess", "cookie-consent", "_ga", "Lonely"].sort((a, b) => names.indexOf(a) - names.indexOf(b)));
    expect(names).toHaveLength(4);
  });
});

describe("edges", () => {
  it("does nothing where there is no document", () => {
    const consent = make({ registry });
    vi.stubGlobal("document", undefined);
    const handle = mount(consent);
    vi.unstubAllGlobals();
    expect(() => handle.destroy()).not.toThrow();
  });
  it.each([["refuse", false], ["accept", true]] as const)("offers %s all on both layers", (part, value) => {
    for (const within of ['[part="banner"]', '[role="dialog"]']) {
      const { consent, handle } = setup();
      if (within !== '[part="banner"]') consent.open();
      q<HTMLButtonElement>(`${within} button[part~="${part}"]`).click();
      expect(consent.state.choices.analytics).toBe(value);
      handle.destroy();
      reset();
    }
  });
  it("closes the panel without recording a choice", () => {
    const { consent } = setup();
    consent.open();
    button("close").click();
    expect(closed()).toBe(true);
    expect(consent.state.status).toBe("undecided");
  });
  it("shows an exempt category as always active, without a switch", () => {
    const { consent } = setup({ registry: [{ name: "lang", category: "functional", exempt: true }] });
    consent.open();
    expect(q("#h-functional").parentElement!.textContent).toContain("Always active");
    expect(root().querySelector("input")).toBeNull();
  });
  it("keeps the focus on a switch when the list changes", () => {
    const { consent } = setup();
    consent.open();
    q<HTMLInputElement>("input").focus();
    consent.declare([{ name: "ad", category: "marketing" }]);
    expect((root().activeElement as HTMLElement).dataset.category).toBe("analytics");
  });
  it("leaves the keyboard alone while the panel is closed, and other keys while it is open", () => {
    const { consent } = setup();
    const press = (key: string) => {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      document.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press("Escape")).toBe(false);
    consent.open();
    expect(press("a")).toBe(false);
    q<HTMLInputElement>("input").focus();
    expect(press("Tab")).toBe(false);
    expect(press("Escape")).toBe(true);
  });
  it("adds the banner once, even when the root of the page changes", async () => {
    setup();
    document.documentElement.append(document.createElement("div"));
    await Promise.resolve();
    expect(document.querySelectorAll("[data-consent-host]")).toHaveLength(1);
  });
});
