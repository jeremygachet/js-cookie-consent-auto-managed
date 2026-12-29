/**
 * Angular adapter. It uses no decorator, so no Angular compilation is needed.
 *
 * @packageDocumentation
 */
import { isPlatformBrowser } from "@angular/common";
import {
  computed,
  DestroyRef,
  type EnvironmentProviders,
  inject,
  InjectionToken,
  makeEnvironmentProviders,
  PLATFORM_ID,
  provideEnvironmentInitializer,
  type Signal,
  signal,
} from "@angular/core";
import type { Category, Consent, ConsentState } from "../core/types.js";
import { type CookieConsentOptions, createCookieConsent } from "../setup.js";

/** What {@link injectCookieConsent} returns. */
export interface AngularCookieConsent {
  /** Current snapshot. */
  state: Signal<ConsentState>;
  /** Signal that tells whether a category, and optionally a vendor, is allowed. */
  allows(category: Category, vendor?: string): Signal<boolean>;
  /** The consent, to call `acceptAll()`, `refuseAll()`, `open()` and so on. */
  consent: Consent;
}

interface Service extends AngularCookieConsent {
  /** Whether the adapter created the consent, and therefore stops it. */
  owned: boolean;
}

const COOKIE_CONSENT = new InjectionToken<Service>("cookie-consent");

/** Builds the injected value. Runs in an injection context. */
function createService(source: CookieConsentOptions | Consent): Service {
  const owned = !("start" in source);
  const consent = "start" in source ? source : createCookieConsent(source);
  const state = signal(consent.state);
  inject(DestroyRef).onDestroy(consent.subscribe((next) => state.set(next)));
  return {
    owned,
    consent,
    state: state.asReadonly(),
    allows: (category, vendor) =>
      computed(() => {
        state();
        return consent.allows(category, vendor);
      }),
  };
}

/**
 * Provides the consent. It starts with the application, in the browser only. A consent created from options is
 * stopped when the application is destroyed; one you pass yourself is never stopped.
 *
 * @param source Options of `createCookieConsent`, or a consent you created yourself.
 *
 * @example
 * bootstrapApplication(AppComponent, {
 *   providers: [provideCookieConsent({ registry: [{ name: "_ga*", category: "analytics" }] })],
 * });
 */
export function provideCookieConsent(source: CookieConsentOptions | Consent = {}): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: COOKIE_CONSENT, useFactory: () => createService(source) },
    provideEnvironmentInitializer(() => {
      const { consent, owned } = inject(COOKIE_CONSENT);
      if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
      consent.start();
      if (owned) inject(DestroyRef).onDestroy(() => consent.stop());
    }),
  ]);
}

/**
 * Consent state of the application. Call it in an injection context.
 *
 * @throws When {@link provideCookieConsent} is missing.
 *
 * @example
 * export class VideoComponent {
 *   readonly marketing = injectCookieConsent().allows("marketing", "YouTube");
 * }
 */
export function injectCookieConsent(): AngularCookieConsent {
  const service = inject(COOKIE_CONSENT, { optional: true });
  if (!service) throw new Error("injectCookieConsent() needs provideCookieConsent() in the providers.");
  return service;
}
