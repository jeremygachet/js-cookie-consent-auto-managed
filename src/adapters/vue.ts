import { getCurrentScope, onScopeDispose, shallowRef, type ShallowRef } from "vue";
import type { Consent, ConsentState } from "../core/types.js";

export function useConsent(consent: Consent): Readonly<ShallowRef<ConsentState>> {
  const state = shallowRef(consent.state);
  const unsubscribe = consent.subscribe((next) => {
    state.value = next;
  });
  if (getCurrentScope()) onScopeDispose(unsubscribe);
  return state;
}
