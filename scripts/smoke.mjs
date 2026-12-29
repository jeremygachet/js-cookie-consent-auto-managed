// Every built entry must import in plain Node without touching window or document (SSR).
for (const entry of ["consentinel", "consentinel/react", "consentinel/vue", "consentinel/stimulus", "consentinel/server", "consentinel/consentinel.iife.js"]) {
  await import(entry);
  console.log("ok", entry);
}
const { createConsent, mountBanner } = await import("consentinel");
const consent = createConsent({ registry: [{ name: "a", category: "analytics" }] }).start();
mountBanner(consent).destroy();
consent.stop();
console.log("ok SSR createConsent, start, mountBanner");
