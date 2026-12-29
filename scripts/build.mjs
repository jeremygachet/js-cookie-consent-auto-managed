import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { chmodSync, readdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });

const adapters = readdirSync("src/adapters").map((file) => `src/adapters/${file}`);

const common = { bundle: true, target: "es2022", legalComments: "none", logLevel: "warning", charset: "utf8" };

await build({
  ...common,
  entryPoints: ["src/index.ts", ...adapters, "src/server.ts"],
  outbase: "src",
  outdir: "dist",
  format: "esm",
  splitting: true,
  chunkNames: "chunks/[name]-[hash]",
  platform: "neutral",
  external: ["node:*", "react", "vue", "svelte", "svelte/*", "solid-js", "@angular/*", "playwright"],
});

await build({
  ...common,
  entryPoints: ["src/bin.ts"],
  outfile: "dist/cli.js",
  format: "esm",
  platform: "node",
  banner: { js: "#!/usr/bin/env node" },
});

// One file each, for pages without a bundler: a global for script tags, a module for import maps.
for (const [format, options] of [["iife", { globalName: "CookieConsent" }], ["esm", {}]]) {
  await build({ ...common, entryPoints: ["src/index.ts"], outfile: `dist/cookie-consent.${format}.js`, format, minify: true, ...options });
}

execFileSync("npx", ["tsc", "-p", "tsconfig.build.json"], { stdio: "inherit" });
chmodSync("dist/cli.js", 0o755);
