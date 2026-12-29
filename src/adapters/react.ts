"use client";
/**
 * React adapter (18 and 19). Works with the Next.js App Router, hence the `"use client"` directive.
 *
 * @packageDocumentation
 */
import {
  createContext,
  createElement,
  Fragment,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { Category, Consent, ConsentState } from "../core/types.js";
import { type CookieConsentOptions, createCookieConsent } from "../setup.js";

const ConsentContext = createContext<Consent | null>(null);

/** What the server renders, and therefore what the browser must render while it hydrates. */
const SERVER_STATE: ConsentState = Object.freeze({
  status: "undecided",
  choices: Object.freeze({}),
  entries: Object.freeze([]),
  needsPrompt: false,
  open: false,
});
const getServerState = () => SERVER_STATE;

/** Props of {@link ConsentProvider}. */
export interface ConsentProviderProps {
  /**
   * Options of `createCookieConsent`, or a consent you created yourself. Read on the first render only.
   *
   * - With options, the provider creates the consent, starts it on mount and stops it on unmount.
   * - With a consent, the provider makes sure it is started and never stops it: it is yours.
   */
  options?: CookieConsentOptions | Consent;
  /** The application. */
  children?: ReactNode;
}

/**
 * Makes the consent available to the tree. It renders safely on a server, where nothing starts.
 *
 * With options, blocking starts in a layout effect: before any `useEffect` of the children, but after their
 * layout effects and after the scripts that ran before React. **The strictest setup is to start the consent in
 * the entry file** and to pass it here: nothing can then write before the guard is installed.
 *
 * @example
 * // main.tsx: the strictest setup
 * import { createCookieConsent } from "js-cookie-consent-auto-managed";
 * import { ConsentProvider } from "js-cookie-consent-auto-managed/react";
 *
 * const consent = createCookieConsent({
 *   registry: [{ name: "_ga*", category: "analytics", vendor: "Google Analytics" }],
 * }).start();
 *
 * createRoot(document.getElementById("root")!).render(
 *   <ConsentProvider options={consent}>
 *     <App />
 *   </ConsentProvider>,
 * );
 *
 * @example
 * // Next.js, app/providers.tsx
 * "use client";
 * export function Providers({ children }: { children: React.ReactNode }) {
 *   return <ConsentProvider options={{ banner: { privacyUrl: "/privacy" } }}>{children}</ConsentProvider>;
 * }
 */
export function ConsentProvider({ options = {}, children }: ConsentProviderProps): ReactNode {
  const [{ consent, owned }] = useState(() =>
    "start" in options
      ? { consent: options, owned: false }
      : { consent: createCookieConsent(options), owned: true },
  );
  // React 18 warns about layout effects on a server, where effects do not run anyway.
  const useStartEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
  useStartEffect(() => {
    consent.start();
    return owned ? () => consent.stop() : undefined;
  }, [consent, owned]);
  return createElement(ConsentContext.Provider, { value: consent }, children);
}

/** What {@link useCookieConsent} returns. */
export interface ReactCookieConsent {
  /** Current snapshot. */
  state: ConsentState;
  /** The consent, to call `acceptAll()`, `refuseAll()`, `save()`, `open()` and so on. */
  consent: Consent;
  /**
   * Whether a category, and optionally a vendor, is allowed. Use it instead of `consent.allows` while
   * rendering: it stays consistent with the server during hydration. It changes with the state, so it is safe
   * in the dependencies of an effect.
   */
  allows(category: Category, vendor?: string): boolean;
}

/**
 * Consent state of the application. The component renders again after each change.
 *
 * On a server and during hydration, everything but `necessary` is refused; the real choice follows
 * immediately.
 *
 * @throws When called outside {@link ConsentProvider}.
 *
 * @example
 * function Statistics() {
 *   const { allows, consent } = useCookieConsent();
 *   const allowed = allows("analytics");
 *   useEffect(() => {
 *     if (allowed) startMeasuring();
 *   }, [allowed]);
 *   return allowed ? null : <button onClick={() => consent.open()}>Allow statistics</button>;
 * }
 */
export function useCookieConsent(): ReactCookieConsent {
  const consent = useContext(ConsentContext);
  if (!consent) throw new Error("useCookieConsent() must be called inside <ConsentProvider>.");
  const subscribe = useCallback((notify: () => void) => consent.subscribe(notify), [consent]);
  const state = useSyncExternalStore(subscribe, () => consent.state, getServerState);
  return useMemo(
    () => ({
      state,
      consent,
      allows: (category, vendor) =>
        state === SERVER_STATE ? category === "necessary" : consent.allows(category, vendor),
    }),
    [state, consent],
  );
}

/** Props of {@link ConsentGate}. */
export interface ConsentGateProps {
  /** Category the content needs. */
  category: Category;
  /** Vendor of the content, when consent may differ from the rest of the category. */
  vendor?: string;
  /** Shown while refused. */
  fallback?: ReactNode;
  /** Shown while allowed. */
  children?: ReactNode;
}

/**
 * Renders its children only while the category is allowed. It only reads the choice: declare what the gated
 * component writes in the registry.
 *
 * @example
 * <ConsentGate category="marketing" vendor="YouTube" fallback={<p>Accept marketing cookies to watch.</p>}>
 *   <VideoPlayer />
 * </ConsentGate>
 */
export function ConsentGate({ category, vendor, fallback = null, children }: ConsentGateProps): ReactNode {
  const { allows } = useCookieConsent();
  return createElement(Fragment, null, allows(category, vendor) ? children : fallback);
}
