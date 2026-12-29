import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createConsentStore } from "../src/adapters/svelte.js";
import type { Declaration } from "../src/core/types.js";
import { createCookieConsent } from "../src/setup.js";
import { has, quiet, reset } from "./helpers.js";

const registry: Declaration[] = [
  { name: "_ga", category: "analytics" },
  { name: "_fbp", category: "marketing", vendor: "Meta" },
];
const options = { registry, banner: false as const };
function running(): boolean {
  document.cookie = "_ga=probe";
  const blocked = !has("_ga");
  document.cookie = "_ga=; max-age=0";
  return blocked;
}

beforeEach(() => void quiet());
afterEach(reset);

describe("createConsentStore", () => {
  it("touches nothing until start, as on a server", () => {
    const store = createConsentStore(options);
    expect(get(store).status).toBe("undecided");
    expect(get(store.allows("analytics"))).toBe(false);
    expect(running()).toBe(false);
  });

  it("works without options", () => {
    const stop = createConsentStore().start();
    expect(document.querySelector("[data-consent-host]")).not.toBeNull();
    stop();
    expect(document.querySelector("[data-consent-host]")).toBeNull();
  });

  it("start returns the function that stops what the store created, and can run again", () => {
    const { start } = createConsentStore(options);
    const stop = start();
    expect(running()).toBe(true);
    stop();
    expect(running()).toBe(false);
    const again = start();
    expect(running()).toBe(true);
    again();
  });

  it("leaves a consent it was given running", () => {
    const consent = createCookieConsent(options);
    const store = createConsentStore(consent);
    expect(store.consent).toBe(consent);
    store.start()();
    expect(running()).toBe(true);
    consent.stop();
  });

  it("follows choices until unsubscribed", () => {
    const store = createConsentStore(options);
    const stop = store.start();
    const seen: string[] = [];
    const unsubscribe = store.subscribe((state) => seen.push(state.status));
    store.consent.acceptAll();
    unsubscribe();
    store.consent.open();
    // The core may notify more than once per choice: only the first and last values are meaningful.
    expect([seen[0], seen.at(-1)]).toEqual(["undecided", "decided"]);
    stop();
  });

  it("allows emits only when the permission of the category and vendor changes", () => {
    const store = createConsentStore(options);
    const stop = store.start();
    const seen: boolean[] = [];
    const unsubscribe = store.allows("marketing", "Meta").subscribe((value) => seen.push(value));
    store.consent.open();
    store.consent.acceptAll();
    store.consent.refuseAll();
    expect(seen).toEqual([false, true, false]);
    unsubscribe();
    stop();
  });
});
