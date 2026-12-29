/**
 * Vue 3 adapter.
 *
 * @packageDocumentation
 */
import {
  type App,
  computed,
  type ComputedRef,
  defineComponent,
  getCurrentInstance,
  inject,
  type InjectionKey,
  onMounted,
  type Plugin,
  type PropType,
  type ShallowRef,
  shallowRef,
  type SlotsType,
  type VNodeChild,
} from "vue";
import type { Category, Consent, ConsentState } from "../core/types.js";
import { type CookieConsentOptions, createCookieConsent } from "../setup.js";

/** What the server renders, and therefore what the browser must render while it hydrates. */
const SERVER_STATE: ConsentState = Object.freeze({
  status: "undecided",
  choices: Object.freeze({}),
  entries: Object.freeze([]),
  needsPrompt: false,
  open: false,
});

interface Provided {
  consent: Consent;
  state: ShallowRef<ConsentState>;
}

const key: InjectionKey<Provided> = Symbol("cookie-consent");

/** What {@link useCookieConsent} returns. */
export interface VueCookieConsent {
  /** Current snapshot, replaced on every change. */
  state: ComputedRef<ConsentState>;
  /** The consent, to call `acceptAll()`, `refuseAll()`, `save()`, `open()` and so on. */
  consent: Consent;
  /**
   * Whether a category, and optionally a vendor, is allowed. Reactive in a template, a `computed` or a
   * `watchEffect`.
   */
  allows(category: Category, vendor?: string): boolean;
}

/**
 * Plugin that provides the consent and registers `<ConsentGate>`. It renders safely on a server, where
 * nothing starts.
 *
 * - With options, the plugin creates the consent, starts it on install and stops it on unmount.
 * - With a consent, the plugin makes sure it is started and never stops it: it is yours.
 *
 * Starting on install blocks before any component is mounted. **The strictest setup is to start the consent in
 * the entry file**, before the other imports that may write cookies, and to pass it here.
 *
 * @param source Options of `createCookieConsent`, or a consent you created yourself.
 *
 * @example
 * // main.ts
 * import { createCookieConsent } from "js-cookie-consent-auto-managed";
 * import { createConsentPlugin } from "js-cookie-consent-auto-managed/vue";
 *
 * const consent = createCookieConsent({
 *   registry: [{ name: "_ga*", category: "analytics", vendor: "Google Analytics" }],
 * }).start();
 *
 * createApp(App).use(createConsentPlugin(consent)).mount("#app");
 */
export function createConsentPlugin(source: CookieConsentOptions | Consent = {}): Plugin<[]> {
  return {
    install(app: App) {
      const owned = !("start" in source);
      const consent = "start" in source ? source : createCookieConsent(source);
      const state = shallowRef(SERVER_STATE);
      app.provide(key, { consent, state });
      app.component("ConsentGate", ConsentGate);
      // A server never unmounts: subscribing there would keep the state of every request alive.
      if (typeof window === "undefined") return;
      const unsubscribe = consent.subscribe((next) => {
        state.value = next;
      });
      consent.start();
      // Wraps `unmount` rather than using `app.onUnmount`, which needs Vue 3.5.
      const unmount = app.unmount.bind(app);
      app.unmount = () => {
        unmount();
        unsubscribe();
        if (owned) consent.stop();
      };
    },
  };
}

/**
 * Consent state of the application.
 *
 * On a server and while a component hydrates, everything but `necessary` is refused; the real choice follows
 * once it is mounted.
 *
 * @throws When the plugin is not installed.
 *
 * @example
 * <script setup lang="ts">
 * const { allows, consent } = useCookieConsent();
 * const statistics = computed(() => allows("analytics"));
 * </script>
 *
 * <template>
 *   <button v-if="!statistics" @click="consent.open()">Allow statistics</button>
 * </template>
 */
export function useCookieConsent(): VueCookieConsent {
  const provided = inject(key, null);
  if (!provided) throw new Error("useCookieConsent() needs app.use(createConsentPlugin()).");
  const { consent, state } = provided;
  // A component that already has its element before being set up is hydrating server HTML.
  const hydrating = shallowRef(Boolean(getCurrentInstance()?.vnode.el));
  if (hydrating.value) {
    onMounted(() => {
      hydrating.value = false;
    });
  }
  const view = computed(() => (hydrating.value ? SERVER_STATE : state.value));
  return {
    consent,
    state: view,
    allows: (category, vendor) =>
      view.value === SERVER_STATE ? category === "necessary" : consent.allows(category, vendor),
  };
}

/**
 * Renders the default slot only while the category is allowed, and the `fallback` slot otherwise. It only reads
 * the choice: declare what the gated component writes in the registry.
 *
 * @example
 * <ConsentGate category="marketing" vendor="YouTube">
 *   <VideoPlayer />
 *   <template #fallback>Accept marketing cookies to watch.</template>
 * </ConsentGate>
 */
export const ConsentGate = defineComponent({
  name: "ConsentGate",
  props: {
    category: { type: String as PropType<Category>, required: true },
    vendor: { type: String, default: undefined },
  },
  slots: Object as SlotsType<{ default?: () => VNodeChild; fallback?: () => VNodeChild }>,
  setup(props, { slots }) {
    const { allows } = useCookieConsent();
    return () => (allows(props.category, props.vendor) ? slots.default?.() : slots.fallback?.());
  },
});

declare module "vue" {
  interface GlobalComponents {
    ConsentGate: typeof ConsentGate;
  }
}
