import { connectEvents } from "./bridge.js";
import { createConsent } from "./core/consent.js";
import type { Consent, ConsentOptions } from "./core/types.js";
import { type BannerOptions, mountBanner } from "./ui/banner.js";

/** Options of {@link createCookieConsent}. */
export interface CookieConsentOptions extends ConsentOptions {
  /** Options of the banner. `false` leaves the interface to you. */
  banner?: BannerOptions | false;
}

/**
 * Everything in one object: detection, blocking, banner and document events. `start()` turns it all on and `stop()`
 * turns it all off. Nothing happens before `start()`, and nothing happens on a server.
 *
 * @example
 * createCookieConsent({
 *   registry: [
 *     { name: "session_id", category: "necessary", purpose: "Keeps you signed in" },
 *     { name: "_ga*", category: "analytics", vendor: "Google Analytics" },
 *   ],
 *   banner: { template: "glass", privacyUrl: "/privacy" },
 * }).start();
 */
export function createCookieConsent(options: CookieConsentOptions = {}): Consent {
  const { banner = {}, ...rest } = options;
  const consent = createConsent(rest);
  const { start, stop } = consent;
  let undo: (() => void)[] = [];

  consent.start = () => {
    start();
    if (undo.length === 0) {
      undo = [connectEvents(consent)];
      if (banner) undo.push(mountBanner(consent, banner).destroy);
    }
    return consent;
  };
  consent.stop = () => {
    for (const fn of undo.splice(0)) fn();
    stop();
  };
  return consent;
}
