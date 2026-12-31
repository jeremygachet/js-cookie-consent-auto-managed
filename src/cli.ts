/**
 * The cookie scanner behind `js-cookie-consent-auto-managed scan`: opens pages in Chromium and compares what they
 * leave behind with the declarations of the site.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { analyze, exitCode, merge, type Found, type RegistryFile } from "./scan.js";

const USAGE = `Usage: npx js-cookie-consent-auto-managed scan <url…> [options]

  --registry <file>  JSON file: { "registry": [...], "toReview": [] }
  --write            add recognised entries to the file; unknown ones go to "toReview"
  --accept           press "Accept all" first, to see what loads after consent
  --json             machine-readable report
  --key <name>       consent storage key (default "cookie-consent")

Exit code: 0 clean, 1 unlisted entry or consent violation, 2 could not scan.`;

/** An error the user can fix: only its message is printed. */
class Failure extends Error {}

/** Playwright is an optional peer, so nothing here depends on its types. */
type LoadPlaywright = () => Promise<{ chromium: any }>;

/** Loads the Playwright of the project first: run by `npx`, this package lives in a cache folder that has none. */
export const loadPlaywright: LoadPlaywright = async () => {
  // A variable keeps TypeScript and bundlers from resolving the optional peer.
  const name = "playwright";
  try {
    return createRequire(join(process.cwd(), "package.json"))(name);
  } catch {
    return import(name);
  }
};

async function loadBrowser(load: LoadPlaywright) {
  let playwright: { chromium: any };
  try {
    playwright = await load();
  } catch {
    throw new Failure("The scanner needs Playwright:\n  npm install -D playwright && npx playwright install chromium");
  }
  try {
    return await playwright.chromium.launch();
  } catch (error) {
    throw new Failure(`Chromium could not start. Run: npx playwright install chromium\n${(error as Error).message.split("\n")[0]}`);
  }
}

/** An error page sets no cookies: it must not pass for a clean one. */
const check = (response: any, url: string) => {
  if (response && !response.ok()) throw new Failure(`${url} answered with HTTP ${response.status()}.`);
};

const settle = async (page: any) => {
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(500);
};

/** Names of everything one page leaves behind. Values are dropped on the spot. */
async function visit(browser: any, url: string, accept: boolean): Promise<Found[]> {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    check(await page.goto(url, { waitUntil: "load" }), url);
    await settle(page);
    let accepted = false;
    if (accept) {
      const button = page.locator('[data-consent-host] [part~="banner"] [part~="accept"]');
      if (await button.isVisible()) {
        await button.click();
        await settle(page);
        check(await page.reload({ waitUntil: "load" }), url);
        await settle(page);
        accepted = true;
      } else process.stderr.write(`cookie-consent: no "Accept all" button on ${url}\n`);
    }
    const found: Found[] = (await context.cookies()).map((c: any) => ({ name: c.name, kind: "cookie", domain: c.domain, httpOnly: c.httpOnly, accepted }));
    for (const frame of page.frames()) {
      const storage: { local: string[]; session: string[]; host: string } | null = await frame
        .evaluate("({ local: Object.keys(localStorage), session: Object.keys(sessionStorage), host: location.hostname })")
        .catch(() => null);
      if (!storage) continue;
      for (const kind of ["local", "session"] as const) {
        for (const name of storage[kind]) found.push({ name, kind, domain: storage.host, accepted });
      }
    }
    return found;
  } finally {
    await context.close();
  }
}

async function main(argv: string[], load: LoadPlaywright): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      registry: { type: "string" },
      write: { type: "boolean" },
      accept: { type: "boolean" },
      json: { type: "boolean" },
      key: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command, ...urls] = positionals;
  if (values.help) return console.log(USAGE), 0;
  if (command !== "scan" || !urls.length) return console.error(USAGE), 2;
  if (values.write && !values.registry) throw new Failure("--write needs --registry <file>.");

  let file: RegistryFile = { registry: [] };
  if (values.registry && existsSync(values.registry)) {
    file = JSON.parse(readFileSync(values.registry, "utf8"));
    if (!Array.isArray(file.registry)) throw new Failure(`${values.registry}: expected { "registry": [...] }.`);
  } else if (values.registry && !values.write) {
    throw new Failure(`${values.registry} does not exist.`);
  }

  const browser = await loadBrowser(load);
  const found: Found[] = [];
  try {
    for (const url of urls) found.push(...(await visit(browser, url, !!values.accept)));
  } finally {
    await browser.close();
  }

  const options = { storageKey: values.key };
  const report = analyze(found, file.registry, options);
  let unlisted = report.unlisted;
  if (values.write) {
    const next = merge(file, report);
    writeFileSync(values.registry!, JSON.stringify(next, null, 2) + "\n");
    unlisted = analyze(found, next.registry, options).unlisted;
  }
  const code = exitCode(unlisted, report.violations);

  if (values.json) {
    console.log(JSON.stringify({ ok: code === 0, entries: report.items, unlisted, violations: report.violations }, null, 2));
  } else {
    for (const i of report.items) {
      const flags = [i.httpOnly && "HttpOnly", !i.listed && "UNLISTED", report.violations.includes(i) && "BEFORE CONSENT"].filter(Boolean);
      const hint = i.suggestion ? ` (suggestion: ${i.suggestion})` : "";
      console.log(`${i.kind.padEnd(7)} ${JSON.stringify(i.name)}  ${i.category}${i.vendor ? ` / ${i.vendor}` : ""}${hint}  ${flags.join(", ")}`);
    }
    console.log(`\n${report.items.length} entries, ${unlisted.length} unlisted, ${report.violations.length} before consent.`);
  }
  return code;
}

/**
 * Runs the command line.
 *
 * @param argv - The arguments, without the node binary and the script.
 * @param load - Loads Playwright, an optional peer dependency.
 * @returns The exit code: 0 clean, 1 unlisted entry or consent violation, 2 could not scan.
 */
export async function run(argv: string[], load: LoadPlaywright): Promise<number> {
  try {
    return await main(argv, load);
  } catch (error) {
    console.error(error instanceof Failure ? error.message : error);
    return 2;
  }
}
