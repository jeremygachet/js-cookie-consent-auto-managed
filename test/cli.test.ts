// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadPlaywright, run } from "../src/cli.js";

/** What the fake browser finds. The real one is covered by `e2e/scanner.e2e.ts`. */
let cookies: { name: string; domain: string; httpOnly: boolean }[];
let frames: (object | null)[];
let button: { isVisible: () => Promise<boolean>; click: () => Promise<void> };
let closed: string[];
let out: string;
let err: string;
let file: string;

/** Pages whose address holds "broken" answer with an error. An address that only differs by its hash has no response. */
const answer = (url: string) => (url.includes("#") ? null : { ok: () => !url.includes("broken"), status: () => 500 });

const page = {
  goto: async (url: string) => { if (url.includes("down")) throw new Error("net::ERR_CONNECTION_REFUSED"); return answer(url); },
  waitForLoadState: async () => { throw new Error("the page never goes idle"); },
  waitForTimeout: async () => {},
  reload: vi.fn(async () => {}),
  locator: () => button,
  frames: () => frames.map((storage) => ({ evaluate: async () => { if (!storage) throw new Error("denied"); return storage; } })),
};
const browser = {
  newContext: async () => ({ newPage: async () => page, cookies: async () => cookies, close: async () => closed.push("context") }),
  close: async () => closed.push("browser"),
};
const load = async () => ({ chromium: { launch: async () => browser } });
const scan = (...args: string[]) => run(["scan", "https://site.test", ...args], load);
const saved = () => JSON.parse(readFileSync(file, "utf8"));

beforeEach(() => {
  file = join(mkdtempSync(join(tmpdir(), "cookie-consent-")), "consent.json");
  cookies = [{ name: "sid", domain: "site.test", httpOnly: true }, { name: "_ga", domain: ".site.test", httpOnly: false }];
  frames = [{ local: ["visitor_stats"], session: ["tab"], host: "site.test" }, null];
  button = { isVisible: async () => true, click: vi.fn(async () => {}) };
  closed = [];
  out = err = "";
  vi.spyOn(console, "log").mockImplementation((text) => void (out += text + "\n"));
  vi.spyOn(console, "error").mockImplementation((text) => void (err += text + "\n"));
  vi.spyOn(process.stderr, "write").mockImplementation((text) => { err += text; return true; });
});
afterEach(() => { vi.restoreAllMocks(); page.reload.mockClear(); });

describe("usage", () => {
  it("prints help", async () => {
    expect(await run(["--help"], load)).toBe(0);
    expect(out).toContain("Usage: npx js-cookie-consent-auto-managed scan");
  });
  it.each([[[]], [["scan"]], [["oops", "https://site.test"]]])("rejects %j", async (args) => {
    expect(await run(args, load)).toBe(2);
    expect(err).toContain("Usage:");
  });
  it("explains what is wrong with the registry option", async () => {
    expect(await scan("--write")).toBe(2);
    expect(await scan("--registry", file)).toBe(2);
    writeFileSync(file, "{}");
    expect(await scan("--registry", file)).toBe(2);
    expect(err).toMatch(/--write needs --registry[^]*does not exist[^]*expected \{ "registry"/);
  });
  it("reports an unknown option", async () => {
    expect(await scan("--oops")).toBe(2);
    expect(err).toContain("--oops");
  });
});

describe("browser", () => {
  it("explains how to install Playwright, then Chromium", async () => {
    expect(await run(["scan", "x"], async () => { throw new Error("not found"); })).toBe(2);
    expect(err).toContain("npm install -D playwright");
    const launch = async () => { throw new Error("no executable\nlong trace"); };
    expect(await run(["scan", "x"], async () => ({ chromium: { launch } }))).toBe(2);
    expect(err).toContain("npx playwright install chromium\nno executable\n");
    expect(err).not.toContain("long trace");
  });
  it("does not call a site clean after an error page", async () => {
    cookies = []; frames = [];
    expect(await run(["scan", "https://site.test/#a", "https://site.test/broken"], load)).toBe(2);
    expect(err).toBe("https://site.test/broken answered with HTTP 500.\n");
  });
  it("closes everything when a page cannot be opened", async () => {
    expect(await run(["scan", "https://down.test"], load)).toBe(2);
    expect(closed).toEqual(["context", "browser"]);
  });
});

describe("report", () => {
  it("lists what was found, and fails", async () => {
    expect(await scan()).toBe(1);
    expect(out).toMatch(/cookie +"sid" +unclassified \(suggestion: necessary\) +HttpOnly, UNLISTED\n/);
    expect(out).toMatch(/cookie +"_ga" +analytics \/ Google Analytics +UNLISTED, BEFORE CONSENT\n/);
    expect(out).toMatch(/local +"visitor_stats" +unclassified \(suggestion: analytics\) +UNLISTED\n/);
    expect(out).toContain("4 entries, 4 unlisted, 1 before consent.");
  });
  it("is available as JSON", async () => {
    expect(await scan("--json")).toBe(1);
    expect(JSON.parse(out)).toMatchObject({ ok: false, entries: { length: 4 }, unlisted: { length: 4 }, violations: [{ name: "_ga" }] });
  });
  it("passes when everything is declared", async () => {
    const names = ["sid", "visitor_stats", "tab"].map((name) => ({ name, category: "necessary", kind: ["cookie", "local", "session"] }));
    writeFileSync(file, JSON.stringify({ registry: names }));
    cookies.pop();
    expect(await scan("--registry", file)).toBe(0);
  });
});

describe("--accept", () => {
  it("accepts, then reads the page again", async () => {
    await scan("--accept");
    expect(button.click).toHaveBeenCalledOnce();
    expect(page.reload).toHaveBeenCalledOnce();
    expect(out).toContain("0 before consent");
  });
  it("says so when there is no banner", async () => {
    button.isVisible = async () => false;
    await scan("--accept");
    expect(err).toContain('no "Accept all" button on https://site.test');
    expect(out).toContain("1 before consent");
  });
});

describe("--write", () => {
  it("creates the file, with unknown names to review only", async () => {
    expect(existsSync(file)).toBe(false);
    expect(await scan("--registry", file, "--write")).toBe(1);
    expect(saved().registry.map((d: { name: string }) => d.name)).toEqual(["_ga"]);
    expect(saved().toReview.map((d: { name: string }) => d.name)).toEqual(["sid", "visitor_stats", "tab"]);
  });
});

describe("the executable", () => {
  /** A project folder with its own Playwright. */
  const project = (playwright: string) => {
    const folder = join(mkdtempSync(join(tmpdir(), "cookie-consent-")), "node_modules/playwright");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "index.js"), playwright);
    vi.spyOn(process, "cwd").mockReturnValue(join(folder, "../.."));
  };
  it("prefers the Playwright of the project", async () => {
    project('module.exports = { chromium: "theirs" }');
    expect(await loadPlaywright()).toEqual({ chromium: "theirs" });
  });
  it("runs with the arguments of the process", async () => {
    project('throw new Error("broken")');
    const { argv, exitCode } = process;
    process.argv = ["node", "cli.js", "scan", "https://site.test"];
    vi.doMock("playwright", () => ({ chromium: { launch: async () => { throw new Error("no executable"); } } }));
    await import("../src/bin.js");
    expect(process.exitCode).toBe(2);
    expect(err).toContain("npx playwright install chromium");
    process.argv = argv;
    process.exitCode = exitCode;
  });
});
