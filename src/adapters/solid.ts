/**
 * Solid 2 adapter.
 *
 * @packageDocumentation
 */
import { type Accessor, createSignal, onSettled } from "solid-js";
import type { Category, Consent, ConsentState } from "../core/types.js";
import { type CookieConsentOptions, createCookieConsent } from "../setup.js";

/** What {@link createConsentSignal} returns. */
export interface SolidCookieConsent {
  /** Current snapshot. */
  state: Accessor<ConsentState>;
  /** Whether a category, and optionally a vendor, is allowed. Reactive in JSX, a memo or an effect. */
  allows(category: Category, vendor?: string): boolean;
  /** The consent, to call `acceptAll()`, `refuseAll()`, `open()` and so on. */
  consent: Consent;
}

/**
 * Creates the consent signals of a component. The consent starts after mounting, which never happens on a
 * server. One created from options is stopped when the owner is disposed; one you pass yourself is never
 * stopped. Call it in a component or inside `createRoot`.
 *
 * @param source Options of `createCookieConsent`, or a consent you created yourself.
 *
 * @example
 * const { allows } = createConsentSignal({ registry: [{ name: "_ga*", category: "analytics" }] });
 * return <Show when={allows("analytics")}>Statistics are on</Show>;
 */
export function createConsentSignal(source: CookieConsentOptions | Consent = {}): SolidCookieConsent {
  const owned = !("start" in source);
  const consent = "start" in source ? source : createCookieConsent(source);
  // The consent writes from its own callbacks, some of which run under the owner.
  const [state, setState] = createSignal(consent.state, { ownedWrite: true });
  onSettled(() => {
    const unsubscribe = consent.subscribe(setState);
    consent.start();
    return () => {
      unsubscribe();
      if (owned) consent.stop();
    };
  });
  return {
    consent,
    state,
    allows(category, vendor) {
      state();
      return consent.allows(category, vendor);
    },
  };
}
