/**
 * Copies the built library into the Salesforce project as a static resource. Run after `npm run build`.
 */
import { copyFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../dist/cookie-consent.iife.js", import.meta.url));
const target = fileURLToPath(new URL("../salesforce/force-app/main/default/staticresources/cookieConsent.js", import.meta.url));

if (!existsSync(source)) {
  console.error("dist/cookie-consent.iife.js is missing: run `npm run build` first.");
  process.exit(1);
}
copyFileSync(source, target);
console.log(`Copied to ${target}`);
