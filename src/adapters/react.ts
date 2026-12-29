import { createElement, Fragment, useCallback, useSyncExternalStore, type ReactNode } from "react";
import type { Category, Consent, ConsentState } from "../core/types.js";

export function useConsent(consent: Consent): ConsentState {
  const subscribe = useCallback((notify: () => void) => consent.subscribe(notify), [consent]);
  const snapshot = () => consent.state;
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function ConsentGate(props: {
  consent: Consent;
  category: Category;
  vendor?: string;
  fallback?: ReactNode;
  children?: ReactNode;
}) {
  useConsent(props.consent);
  return createElement(Fragment, null, props.consent.allows(props.category, props.vendor) ? props.children : props.fallback);
}
