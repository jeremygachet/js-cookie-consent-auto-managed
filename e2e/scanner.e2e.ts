import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startFixture, type Fixture } from "./fixtures.js";

const cli = join(import.meta.dirname, "../dist/cli.js");
const file = join(mkdtempSync(join(tmpdir(), "cookie-consent-")), "consent.json");
let fixture: Fixture;

const scan = (...args: string[]) =>
  new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile("node", [cli, "scan", fixture.url, ...args], (error, stdout, stderr) => resolve({ code: (error?.code as number) ?? 0, stdout, stderr }));
  });

beforeAll(async () => {
  fixture = await startFixture();
  writeFileSync(file, JSON.stringify({ registry: [] }));
});
afterAll(() => fixture.server.close());

describe("cookie-consent scan", () => {
  it("finds the HttpOnly cookie and fails on it being unlisted", async () => {
    const run = await scan("--registry", file, "--json");
    expect(run.code, run.stderr).toBe(1);
    const report = JSON.parse(run.stdout);
    expect(report.entries).toContainEqual(expect.objectContaining({ name: "app_session", httpOnly: true, listed: false }));
  });

  it("writes unknown names to toReview, never to registry", async () => {
    await scan("--registry", file, "--write", "--accept");
    const out = JSON.parse(readFileSync(file, "utf8"));
    expect(out.toReview.map((r: { name: string }) => r.name)).toContain("app_session");
    expect(out.registry.map((d: { name: string }) => d.name)).not.toContain("app_session");
  });

  it("passes once everything is declared and accepted", async () => {
    const names = ["app_session", "server_extra", "_ga"].map((name) => ({ name, category: name === "_ga" ? "analytics" : "necessary" }));
    writeFileSync(file, JSON.stringify({ registry: names }));
    const run = await scan("--registry", file, "--accept");
    expect(run.code, run.stdout + run.stderr).toBe(0);
    expect(run.stdout).toContain('"_ga"');
  });

  it("exits 2 with a message when the registry is missing", async () => {
    const run = await scan("--registry", "/nope.json");
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("does not exist");
  });
});
