import type { Consent } from "../core/types.js";

/**
 * Pass Stimulus' `Controller` in, so that this file needs no dependency:
 * `application.register("consent", createConsentController(Controller, consent))`
 */
export function createConsentController<T extends new (...args: any[]) => object>(Controller: T, consent: Consent) {
  return class ConsentController extends Controller {
    open(event?: Event) {
      event?.preventDefault();
      consent.open();
    }
    acceptAll() {
      consent.acceptAll();
    }
    refuseAll() {
      consent.refuseAll();
    }
  };
}
