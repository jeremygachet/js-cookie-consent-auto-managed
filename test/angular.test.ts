import "@angular/compiler";
import {
  type ApplicationRef,
  createEnvironmentInjector,
  type EnvironmentInjector,
  Injector,
  PLATFORM_ID,
  type Provider,
  runInInjectionContext,
} from "@angular/core";
import { IMAGE_CONFIG } from "@angular/common";
import { createApplication } from "@angular/platform-browser";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { injectCookieConsent, provideCookieConsent } from "../src/adapters/angular.js";
import type { Declaration } from "../src/core/types.js";
import { createCookieConsent } from "../src/setup.js";
import { has, quiet, reset } from "./helpers.js";

const registry: Declaration[] = [
  { name: "_ga", category: "analytics" },
  { name: "_fbp", category: "marketing", vendor: "Meta" },
];
const options = { registry, banner: false as const };
let app: ApplicationRef | undefined;

function running(): boolean {
  document.cookie = "_ga=probe";
  const blocked = !has("_ga");
  document.cookie = "_ga=; max-age=0";
  return blocked;
}
async function setup(source?: Parameters<typeof provideCookieConsent>[0], extra: Provider[] = []) {
  // Otherwise Angular checks the images 200 ms later, when a slow machine may have closed the document already.
  const images = { provide: IMAGE_CONFIG, useValue: { disableImageSizeWarning: true, disableImageLazyLoadWarning: true } };
  app = await createApplication({ providers: [images, provideCookieConsent(source), ...extra] });
  return runInInjectionContext(app.injector, injectCookieConsent);
}
function destroy(): void {
  app?.destroy();
  app = undefined;
}

beforeEach(() => void quiet());
afterEach(() => {
  destroy();
  reset();
});

describe("provideCookieConsent", () => {
  it("starts in the browser, follows choices and stops what it created", async () => {
    const { state, allows, consent } = await setup(options);
    const marketing = allows("marketing", "Meta");
    expect(running()).toBe(true);
    expect(state().status).toBe("undecided");
    expect(marketing()).toBe(false);
    consent.acceptAll();
    expect(marketing()).toBe(true);
    expect(state().status).toBe("decided");
    consent.refuseAll();
    expect(marketing()).toBe(false);
    destroy();
    expect(running()).toBe(false);
    consent.open();
    expect(state().open).toBe(false);
  });

  it("works without options", async () => {
    await setup();
    expect(document.querySelector("[data-consent-host]")).not.toBeNull();
    destroy();
    expect(document.querySelector("[data-consent-host]")).toBeNull();
  });

  it("leaves a consent it was given running", async () => {
    const existing = createCookieConsent(options);
    const { consent } = await setup(existing);
    expect(consent).toBe(existing);
    destroy();
    expect(running()).toBe(true);
    existing.stop();
  });

  it("does not start on a server", async () => {
    await setup(options, [{ provide: PLATFORM_ID, useValue: "server" }]);
    expect(running()).toBe(false);
  });
});

it("injectCookieConsent throws without the provider", () => {
  const injector = createEnvironmentInjector([], Injector.NULL as EnvironmentInjector);
  expect(() => runInInjectionContext(injector, injectCookieConsent)).toThrow("provideCookieConsent()");
  injector.destroy();
});
