// Minified + gzipped size of what each entry pulls in.
import { build } from "esbuild";
import { gzipSync } from "node:zlib";

for (const entry of ["index", "adapters/react", "adapters/vue", "adapters/svelte", "adapters/angular", "adapters/solid", "adapters/stimulus", "server", "cookie-consent.iife"]) {
  const out = await build({
    entryPoints: [`dist/${entry}.js`], bundle: true, minify: true, write: false, format: "esm",
    platform: "neutral", logLevel: "error", external: ["node:*", "react", "vue", "svelte", "svelte/*", "solid-js", "@angular/*"],
  });
  const code = out.outputFiles[0].contents;
  console.log(`${entry.padEnd(20)} ${(code.length / 1024).toFixed(1)} kB min  ${(gzipSync(code, { level: 9 }).length / 1024).toFixed(1)} kB gzip`);
}
