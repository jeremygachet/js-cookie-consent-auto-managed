import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { css } from "../src/ui/styles.js";
import { templateCss } from "../src/ui/templates.js";

const names = (text: string, pattern: RegExp) => [...new Set(Array.from(text.matchAll(pattern), (m) => m[1]!))].sort();
const readme = readFileSync("README.md", "utf8");
const styles = css + templateCss;

it("documents every variable, and only those", () => {
  const used = names(styles, /var\((--consent-[a-z-]+)/g);
  expect(names(readme, /^\| `(--consent-[a-z-]+)`/gm)).toEqual(used);
  expect(Number(/the same (\d+) variables/.exec(readme)![1])).toBe(used.length);
});
it("documents every entrance", () => {
  const listed = /The entrances are ([^]*?) and `none`/.exec(readme)![1]!;
  expect(names(listed, /`(consent-[a-z]+)`/g)).toEqual(names(styles, /@keyframes (consent-[a-z]+)/g));
});
