import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Browser, BrowserContext, Page } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { engine, startFixture, type Fixture } from "./fixtures.js";

const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

let fixture: Fixture;
let browser: Browser;
let context: BrowserContext;
let page: Page;
let errors: string[];

beforeAll(async () => {
  fixture = await startFixture();
  browser = await engine.launch();
});
afterAll(async () => {
  await browser.close();
  fixture.server.close();
});
beforeEach(async () => {
  fixture.requests.length = fixture.records.length = 0;
  errors = [];
  context = await browser.newContext({ reducedMotion: "reduce" });
  page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("404") && errors.push(m.text()));
});
afterEach(async () => {
  expect(errors).toEqual([]);
  await context.close();
});

const open = async (path = "/") => {
  await page.goto(fixture.url + path, { waitUntil: "load" });
};
const jar = async () => (await context.cookies()).map((c) => c.name).sort();
const banner = () => page.locator('[data-consent-host] [part~="banner"]');
const dialog = () => page.getByRole("dialog");
const button = (name: string) => page.getByRole("button", { name });
const violations = () => page.evaluate(() => (window as any).violations as string[]);
const axeViolations = async () => {
  await page.evaluate(axe);
  // Wait for the entrance animation: contrast is measured on the settled banner.
  await page.waitForTimeout(400);
  return page.evaluate(async () => (await (window as any).axe.run()).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target.join(" ")).join(", ")}`));
};

describe("strict CSP page", () => {
  it("styles the banner without any violation, refuse and accept alike", async () => {
    await open();
    await expect.poll(() => banner().isVisible()).toBe(true);
    const look = (name: string) =>
      button(name).evaluate((el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height), bg: s.backgroundColor, fg: s.color, font: s.font, border: s.border, top: Math.round(r.top) };
      });
    const refuse = await look("Reject all");
    expect(await look("Accept all")).toEqual(refuse);
    expect(refuse.h).toBeGreaterThanOrEqual(44);
    expect(await banner().evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
    expect(await violations()).toEqual([]);
  });
});

describe("cookies", () => {
  it("refuses an unknown cookie set by JavaScript, through both APIs", async () => {
    await open();
    await page.evaluate(async () => {
      document.cookie = "brand_new=1; path=/";
      await window.cookieStore?.set("brand_new_async", "1");
    });
    expect(await jar()).not.toContain("brand_new");
    expect(await jar()).not.toContain("brand_new_async");
    const entry = await page.evaluate(() => (window as any).consent.state.entries.find((e: any) => e.name === "brand_new"));
    expect(entry).toMatchObject({ category: "unclassified", blocked: true });
  });

  it("deletes a readable server cookie and cannot see the HttpOnly one", async () => {
    await open();
    await expect.poll(jar).toEqual(["app_session"]);
    const names = await page.evaluate(() => (window as any).consent.state.entries.map((e: any) => e.name));
    expect(names).toContain("server_extra");
  });

  it("goes from accept to withdraw", async () => {
    await open();
    expect(await page.evaluate(() => (window as any).order)).toBeUndefined();
    await button("Accept all").click();
    await expect.poll(() => page.evaluate(() => (window as any).order)).toEqual(["external", "inline"]);
    await expect.poll(jar).toContain("_ga");
    const record = JSON.parse((await page.evaluate(() => localStorage.getItem("cookie-consent")))!);
    expect(record.choices).toEqual({ analytics: true, marketing: true });
    await expect.poll(() => fixture.records.map((body) => JSON.parse(body))).toEqual([record]);

    await page.reload();
    expect(await banner().isVisible()).toBe(false);
    await page.getByRole("button", { name: "Preferences" }).click();
    await dialog().getByRole("button", { name: "Reject all" }).click();
    await expect.poll(jar).toEqual(["app_session"]);
    await page.evaluate(() => (document.cookie = "_ga=2; path=/"));
    expect(await jar()).not.toContain("_ga");
    expect(await violations()).toEqual([]);
  });

  it("removes cookies set on a parent path", async () => {
    await open();
    await context.addCookies([{ name: "leftover", value: "1", domain: "127.0.0.1", path: "/" }]);
    await page.evaluate(() => (window as any).consent.declare([]));
    await expect.poll(jar).not.toContain("leftover");
  });

  it("restores the natives on stop", async () => {
    await open();
    const restored = await page.evaluate(() => {
      const w = window as any;
      w.consent.start();
      w.consent.stop();
      return [
        Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!.set === w.natives.cookie,
        Storage.prototype.setItem === w.natives.setItem,
        Element.prototype.setAttribute === w.natives.setAttribute,
        window.cookieStore?.set === w.natives.cookieStoreSet,
      ];
    });
    expect(restored).toEqual([true, true, true, true]);
  });

  it("filters Set-Cookie on the server, HttpOnly included", async () => {
    await open("/server-side");
    expect(await jar()).toEqual(["app_session"]);
  });
});

describe("autoBlock", () => {
  it("does not request a third-party script before consent", async () => {
    await open();
    await page.waitForTimeout(300);
    expect(fixture.requests).not.toContain("/remote.js");
    await button("Accept all").click();
    await expect.poll(() => page.evaluate(() => (window as any).remoteRan)).toBe(true);
    expect(fixture.requests).toContain("/remote.js");
  });
});

describe("accessibility", () => {
  it.each(["en", "fr"])("has no axe violation on either layer (%s)", async (lang) => {
    await open(`/?lang=${lang}`);
    expect(await axeViolations()).toEqual([]);
    await page.evaluate(() => (document.cookie = "brand_new=1"));
    await button(lang === "fr" ? "Choisir" : "Choose").click();
    expect(await axeViolations()).toEqual([]);
  });

  it.each(["card", "bar", "glass", "center", "paper", "arcade"])("%s: readable in light and dark, refuse and accept alike", async (template) => {
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await open(`/?template=${template}`);
      const look = (name: string) => button(name).evaluate((el) => {
        const { backgroundColor, color, font, border, boxShadow } = getComputedStyle(el);
        const { width, height } = el.getBoundingClientRect();
        return { backgroundColor, color, font, border, boxShadow, width: Math.round(width), height: Math.round(height) };
      });
      expect(await look("Accept all")).toEqual(await look("Reject all"));
      expect(await axeViolations()).toEqual([]);
      await button("Choose").click();
      expect(await axeViolations()).toEqual([]);
      await page.keyboard.press("Escape");
    }
    expect(await violations()).toEqual([]);
  });

  it("works from the keyboard: focus trap, Escape, focus returned", async () => {
    await open();
    await button("Choose").focus();
    await page.keyboard.press("Enter");
    const focusedInDialog = () =>
      page.evaluate(() => {
        const root = document.querySelector("[data-consent-host]")!.shadowRoot!;
        return root.querySelector('[role="dialog"]')!.contains(root.activeElement);
      });
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      expect(await focusedInDialog()).toBe(true);
    }
    await page.keyboard.press("Escape");
    expect(await dialog().isVisible()).toBe(false);
    expect(await page.evaluate(() => document.querySelector("[data-consent-host]")!.shadowRoot!.activeElement?.textContent)).toBe("Choose");
    expect(await page.evaluate(() => (window as any).consent.state.status)).toBe("undecided");
  });

  it("reaches the banner first, answers, and goes on with the page", async () => {
    await open();
    const focused = () =>
      page.evaluate(() => {
        const el = document.activeElement!;
        return (el.shadowRoot?.activeElement ?? el).textContent;
      });
    // Some browsers skip links with Tab: the first stop is the policy or the first button.
    await page.keyboard.press("Tab");
    if ((await focused()) === "Privacy policy") await page.keyboard.press("Tab");
    expect(await focused()).toBe("Reject all");
    await page.keyboard.press("Enter");
    await expect.poll(() => banner().isVisible()).toBe(false);
    const next: (string | null)[] = [];
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press("Tab");
      next.push(await focused());
    }
    expect(next).toEqual(["Cookies", "Preferences"]);
  });

  it("names in the record the text that was on the screen", async () => {
    await open("/?lang=fr");
    await button("Tout refuser").click();
    await expect.poll(() => fixture.records.length).toBe(1);
    const all = await page.evaluate(() =>
      (window as any).CookieConsent.notices({ registry: (window as any).registry, banner: { privacyUrl: "/privacy" } }));
    expect(JSON.parse(fixture.records[0]!).notice).toEqual({ lang: "fr", hash: all.find((n: any) => n.lang === "fr").hash });
  });

  it("fits a phone screen", async () => {
    await page.setViewportSize({ width: 320, height: 568 });
    await open("/?lang=fr");
    await button("Choisir").click();
    expect(await dialog().evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
});

describe("small screens", () => {
  /** Labels of the buttons of a layer that a visitor cannot see and press without scrolling. */
  const unreachable = (layer: string) =>
    page.evaluate((selector) => {
      const root = document.querySelector("[data-consent-host]")!.shadowRoot!;
      return Array.from(root.querySelectorAll<HTMLElement>(`${selector} button`))
        .filter((b) => {
          const r = b.getBoundingClientRect();
          return ![r.top + 2, r.bottom - 2].every((y) => root.elementFromPoint(r.left + r.width / 2, y) === b);
        })
        .map((b) => b.textContent);
    }, layer);

  for (const template of ["card", "bar", "glass", "center", "paper", "arcade"]) {
    it(`${template}: shows every button without scrolling, in every language`, async () => {
      for (const [width, height] of [[320, 568], [375, 667], [667, 375]] as const) {
        await page.setViewportSize({ width, height });
        for (const lang of ["en", "fr", "de", "es", "it"]) {
          await context.clearCookies();
          await open(`/?template=${template}&lang=${lang}`);
          const where = `${width}x${height} ${lang}`;
          expect(await unreachable(".banner"), `banner ${where}`).toEqual([]);
          await page.locator("[data-consent-open]").evaluate((el: HTMLElement) => el.click());
          expect(await unreachable(".panel"), `panel ${where}`).toEqual([]);
          // No strip of text may show between the buttons and the lower edge.
          const gap = await page.evaluate(() => {
            const panel = document.querySelector("[data-consent-host]")!.shadowRoot!.querySelector(".panel")!;
            const edge = panel.getBoundingClientRect().bottom - parseFloat(getComputedStyle(panel).borderBottomWidth);
            return Math.abs(edge - panel.querySelector(".actions")!.getBoundingClientRect().bottom);
          });
          expect(gap, `gap ${where}`).toBeLessThan(1);
        }
      }
    });
  }

  it("gives refuse and accept the same look in every template, light and dark", async () => {
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const template of ["card", "bar", "glass", "center", "paper", "arcade"]) {
        await context.clearCookies();
        await open(`/?template=${template}`);
        const look = (name: string) =>
          button(name).evaluate((el) => {
            const s = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return [Math.round(r.width), Math.round(r.height), Math.round(r.top), s.backgroundColor, s.color, s.font, s.border, s.boxShadow, s.clipPath, s.opacity];
          });
        expect(await look("Accept all"), `${template} ${colorScheme}`).toEqual(await look("Reject all"));
      }
    }
  });

  it("goes away after its closing fade when motion is allowed", async () => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await open();
    await button("Choose").click();
    await expect.poll(() => dialog().isVisible()).toBe(true);
    await expect.poll(() => banner().isVisible()).toBe(false);
    await dialog().getByRole("button", { name: "Reject all" }).click();
    await expect.poll(() => dialog().isVisible()).toBe(false);
  });

  it("never hides the focused switch behind the buttons", async () => {
    await page.setViewportSize({ width: 320, height: 568 });
    await open("/?lang=fr");
    await button("Choisir").click();
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press("Tab");
      const hidden = await page.evaluate(() => {
        const root = document.querySelector("[data-consent-host]")!.shadowRoot!;
        const focused = root.activeElement!.getBoundingClientRect();
        return focused.bottom > root.querySelector(".panel .actions")!.getBoundingClientRect().top;
      });
      expect(hidden).toBe(false);
    }
  });
});

describe("example page", () => {
  it("runs", async () => {
    await open("/examples/");
    await page.locator("#write").click();
    expect(await jar()).not.toContain("_ga");
    await button("Accept all").click();
    await expect.poll(jar).toContain("_ga");
    expect(await jar()).not.toContain("never_declared");
    expect(await page.locator("#out").textContent()).toContain("never_declared");
  });
});
