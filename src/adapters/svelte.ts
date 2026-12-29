/**
 * Svelte adapter, for Svelte 3 to 5. It only relies on `svelte/store`.
 *
 * @packageDocumentation
 */
import { derived, type Readable, readable } from "svelte/store";
import type { Category, Consent, ConsentState } from "../core/types.js";
import { type CookieConsentOptions, createCookieConsent } from "../setup.js";

/** Store of the consent state. Use `$store` in a component. */
export interface ConsentStore extends Readable<ConsentState> {
  /** The consent, to call `acceptAll()`, `refuseAll()`, `open()` and so on. */
  consent: Consent;
  /**
   * Starts the consent and returns the function that undoes it. Made for `onMount`, which never runs on a
   * server.
   */
  start(): () => void;
  /** Store that tells whether a category, and optionally a vendor, is allowed. */
  allows(category: Category, vendor?: string): Readable<boolean>;
}

/**
 * Creates a Svelte store around a consent.
 *
 * With options, the function returned by `start()` stops the consent. A consent you pass yourself is started if
 * needed and never stopped: it is yours.
 *
 * @param source Options of `createCookieConsent`, or a consent you created yourself.
 *
 * @example
 * <script>
 *   import { onMount } from "svelte";
 *   const consent = createConsentStore();
 *   const analytics = consent.allows("analytics");
 *   onMount(consent.start);
 * </script>
 * {#if $analytics}<Statistics />{/if}
 */
export function createConsentStore(source: CookieConsentOptions | Consent = {}): ConsentStore {
  const owned = !("start" in source);
  const consent = "start" in source ? source : createCookieConsent(source);
  const state = readable(consent.state, (set) => consent.subscribe(set));
  return {
    consent,
    subscribe: state.subscribe,
    start() {
      consent.start();
      return () => {
        if (owned) consent.stop();
      };
    },
    allows: (category, vendor) => derived(state, () => consent.allows(category, vendor)),
  };
}
