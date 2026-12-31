import { readFileSync } from "node:fs";
import axe from "axe-core";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { css } from "../src/ui/styles.js";
import { TEMPLATES, templateCss } from "../src/ui/templates.js";
import { startFixture, type Fixture } from "./fixtures.js";

/** A value for each public variable that no template uses. */
const VALUES: Record<string, string> = {
  surface: "rgb(1, 2, 3)", text: "rgb(4, 5, 6)", muted: "rgb(7, 8, 9)", accent: "rgb(10, 11, 12)", "accent-text": "rgb(13, 14, 15)",
  border: "rgb(16, 17, 18)", focus: "rgb(19, 20, 21)", opacity: "41%", blur: "3px", saturate: "2.3", backdrop: "rgb(22, 23, 24)",
  "background-image": "linear-gradient(red, blue)", shadow: "0 0 7px red",
  font: "serif", "font-size": "17px", "line-height": "1.83", "title-font": "fantasy", "title-size": "31px", "title-weight": "300", align: "end",
  radius: "13px", "panel-radius": "11px", "border-width": "5px",
  "button-radius": "7px", "button-border-width": "4px", "button-height": "61px", "button-weight": "300", "button-transform": "uppercase", "button-shadow": "0 0 9px blue",
  space: "15px", width: "333px", "panel-width": "444px", offset: "37px", inset: "11px 12px auto auto", margin: "3px 5px", "floating-inset": "auto 19px 23px auto",
  enter: "consent-fade", "enter-panel": "consent-fade", duration: "1.23s", easing: "linear", z: "77",
};

let fixture: Fixture;
let browser: Browser;
let page: Page;
beforeAll(async () => {
  fixture = await startFixture();
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
});
afterAll(async () => { await browser.close(); fixture.server.close(); });

/** Computed styles of the banner, the panel and the permanent button, without the variables themselves. */
const styles = () =>
  page.evaluate(() => {
    const root = document.querySelector("[data-consent-host]")!.shadowRoot!;
    const out: string[] = [];
    for (const selector of [".banner", ".backdrop", ".floating"]) {
      const layer = root.querySelector<HTMLElement>(selector)!;
      const { hidden } = layer;
      layer.hidden = false;
      // Reads the final look, not a moment of the entrance.
      for (const animation of layer.getAnimations({ subtree: true })) animation.finish();
      for (const el of [layer, ...layer.querySelectorAll<HTMLElement>("h2, p, .choice, .secondary, .panel, .head span")]) {
        const s = getComputedStyle(el);
        out.push(Array.from(s).filter((name) => !name.startsWith("--")).map((name) => s.getPropertyValue(name)).join(";"));
      }
      layer.hidden = hidden;
    }
    const button = root.querySelector<HTMLElement>(".panel button")!;
    button.focus();
    out.push(getComputedStyle(button).outlineColor);
    button.blur();
    return out.join("\n");
  });

it("lists every variable", () => {
  const used = new Set(Array.from((css + templateCss).matchAll(/var\(--consent-([a-z-]+)/g), (m) => m[1]!));
  expect(Object.keys(VALUES).sort()).toEqual([...used].sort());
});

describe.each(TEMPLATES)("%s", (template) => {
  it("obeys every variable", async () => {
    await page.goto(`${fixture.url}/?template=${template}`);
    await page.evaluate(() => (window as any).consent.open());
    // Transitions would show the former value.
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync("* { transition: none !important; }");
      document.querySelector("[data-consent-host]")!.shadowRoot!.adoptedStyleSheets.push(sheet);
    });
    const ignored: string[] = [];
    await styles(); // takes the focus away from the panel
    const before = await styles();
    expect(await styles()).toBe(before);
    for (const [name, value] of Object.entries(VALUES)) {
      const set = (v: string) => page.evaluate(([n, x]) => document.documentElement.style.setProperty(n!, x!), [`--consent-${name}`, v]);
      await set(value);
      if ((await styles()) === before) ignored.push(name);
      await set("");
    }
    expect(ignored).toEqual([]);
  });
});

it("takes the template of the README, made of variables only, over the variables of the page", async () => {
  const ocean = /```css\n(\[data-consent-host\]\[data-template="ocean"\][^`]+)```/.exec(readFileSync("README.md", "utf8"))![1]!;
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto(`${fixture.url}/?template=ocean`);
    await page.evaluate((css) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(`:root { color-scheme: light dark; --consent-radius: 1px; --consent-font-size: 16px; } ${css}`);
      document.adoptedStyleSheets = [sheet];
    }, ocean);
    const look = () => page.evaluate(() => {
      const banner = document.querySelector("[data-consent-host]")!.shadowRoot!.querySelector(".banner")!;
      const s = getComputedStyle(banner);
      const { left, right } = banner.getBoundingClientRect();
      return [s.borderRadius, s.fontSize, s.width, Math.round(left - (document.documentElement.clientWidth - right)), getComputedStyle(banner.querySelector(".choice")!).backgroundColor];
    });
    await expect.poll(look).toEqual(["24px", "16px", "520px", 0, colorScheme === "light" ? "rgb(0, 80, 110)" : "rgb(127, 214, 238)"]);
    await page.evaluate(axe.source);
    expect(await page.evaluate(async () => (await (window as any).axe.run("[data-consent-host]")).violations.map((v: any) => v.id))).toEqual([]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ocean-${colorScheme}.png` });
  }
});
