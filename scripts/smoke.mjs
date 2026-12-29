// Every built entry must import in plain Node without touching window or document (SSR).
// Angular packages are published partially compiled: without its build tool, Angular links them with this compiler.
await import("@angular/compiler");

const name = "js-cookie-consent-auto-managed";
const entries = ["", "/react", "/vue", "/svelte", "/angular", "/solid", "/stimulus", "/server", "/cookie-consent.iife.js", "/cookie-consent.esm.js"];
for (const entry of entries.map((path) => name + path)) {
  await import(entry);
  console.log("ok", entry);
}
const { createCookieConsent } = await import(name);
const consent = createCookieConsent({ registry: [{ name: "a", category: "analytics" }] }).start();
consent.stop();
console.log("ok createCookieConsent on a server");
