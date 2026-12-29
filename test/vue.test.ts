import { renderToString } from "@vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type App, computed, createApp, createSSRApp, defineComponent, h, nextTick, onMounted, resolveComponent } from "vue";
import { ConsentGate, createConsentPlugin, useCookieConsent } from "../src/adapters/vue.js";
import type { Declaration } from "../src/core/types.js";
import { createCookieConsent } from "../src/setup.js";
import { has, quiet, reset } from "./helpers.js";

const registry: Declaration[] = [
  { name: "_ga", category: "analytics" },
  { name: "_fbp", category: "marketing", vendor: "Meta" },
];
const options = { registry, banner: false as const };

let app: App | undefined;
let api: ReturnType<typeof useCookieConsent>;

const Probe = defineComponent(() => {
  api = useCookieConsent();
  const analytics = computed(() => api.allows("analytics"));
  return () => h("p", `${api.state.value.status} ${analytics.value}`);
});
const container = () => document.body.appendChild(document.createElement("div"));
function mount(next: App) {
  app = next;
  const host = container();
  app.mount(host);
  return host;
}
function unmount() {
  app!.unmount();
  app = undefined;
}
function running(): boolean {
  document.cookie = "_ga=probe";
  const blocked = !has("_ga");
  document.cookie = "_ga=; max-age=0";
  return blocked;
}
async function onServer(next: () => App): Promise<string> {
  vi.stubGlobal("window", undefined);
  try {
    return await renderToString(next());
  } finally {
    vi.unstubAllGlobals();
  }
}

beforeEach(() => void quiet());
afterEach(() => {
  if (app) unmount();
  reset();
});

describe("createConsentPlugin", () => {
  it("starts on install, follows choices and stops what it created", async () => {
    const next = createApp(Probe).use(createConsentPlugin(options));
    expect(running()).toBe(true);
    const host = mount(next);
    expect(host.textContent).toBe("undecided false");
    api.consent.acceptAll();
    await nextTick();
    expect(host.textContent).toBe("decided true");
    api.consent.refuseAll();
    await nextTick();
    expect(host.textContent).toBe("decided false");
    unmount();
    expect(running()).toBe(false);
  });

  it("works without options and shows the banner", () => {
    mount(createApp(Probe).use(createConsentPlugin()));
    expect(document.querySelector("[data-consent-host]")).not.toBeNull();
    unmount();
    expect(document.querySelector("[data-consent-host]")).toBeNull();
  });

  it("leaves a consent it was given running, but stops listening to it", () => {
    const consent = createCookieConsent(options).start();
    mount(createApp(Probe).use(createConsentPlugin(consent)));
    expect(api.consent).toBe(consent);
    const { state } = api;
    unmount();
    consent.acceptAll();
    expect(running()).toBe(false);
    consent.refuseAll();
    expect(running()).toBe(true);
    expect(state.value.status).toBe("undecided");
    consent.stop();
  });

  it("is already blocking when children mount", () => {
    let written: boolean | undefined;
    const Tracker = defineComponent(() => {
      onMounted(() => {
        document.cookie = "_ga=1";
        written = has("_ga");
      });
      return () => null;
    });
    mount(createApp(Tracker).use(createConsentPlugin(options)));
    expect(written).toBe(false);
  });
});

describe("useCookieConsent", () => {
  it("works outside a component, through app.runWithContext", () => {
    app = createApp(Probe).use(createConsentPlugin(options));
    const outside = app.runWithContext(useCookieConsent);
    expect(outside.allows("analytics")).toBe(false);
    outside.consent.acceptAll();
    expect(outside.allows("analytics")).toBe(true);
    expect(outside.state.value.status).toBe("decided");
    app.mount(container());
  });

  it("throws without the plugin", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => createApp(Probe).mount(container())).toThrow("app.use(createConsentPlugin())");
  });
});

describe("server rendering", () => {
  const Page = defineComponent(() => {
    const { allows } = useCookieConsent();
    return () => [
      h(Probe),
      h("span", `${allows("necessary")}`),
      h(ConsentGate, { category: "analytics" }, { default: () => h("b", "yes"), fallback: () => h("i", "no") }),
    ];
  });

  it("renders the refused state without starting or subscribing", async () => {
    const consent = createCookieConsent(options);
    const subscribe = vi.spyOn(consent, "subscribe");
    const start = vi.spyOn(consent, "start");
    const html = await onServer(() => createSSRApp(Page).use(createConsentPlugin(consent)));
    expect(html.replace(/<!--.*?-->/g, "")).toBe("<p>undecided false</p><span>true</span><i>no</i>");
    expect(subscribe).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it("hydrates without mismatch when the visitor already accepted", async () => {
    const host = container();
    host.innerHTML = await onServer(() => createSSRApp(Page).use(createConsentPlugin(options)));
    const consent = createCookieConsent(options).start();
    consent.acceptAll();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnings = vi.spyOn(console, "warn");
    app = createSSRApp(Page).use(createConsentPlugin(consent));
    app.mount(host);
    await nextTick();
    expect(errors).not.toHaveBeenCalled();
    expect(warnings).not.toHaveBeenCalled();
    expect(host.textContent).toBe("decided truetrueyes");
    consent.stop();
  });
});

describe("ConsentGate", () => {
  it("switches between the slots for a category and a vendor", async () => {
    const consent = createCookieConsent(options).start();
    const Root = () => h(ConsentGate, { category: "marketing", vendor: "Meta" }, { default: () => "yes", fallback: () => "no" });
    const host = mount(createApp(Root).use(createConsentPlugin(consent)));
    expect(host.textContent).toBe("no");
    consent.acceptAll();
    await nextTick();
    expect(host.textContent).toBe("yes");
    consent.stop();
  });

  it("is registered globally and tolerates missing slots", () => {
    const Root = { render: () => h(resolveComponent("ConsentGate"), { category: "analytics" }) };
    const host = mount(createApp(Root).use(createConsentPlugin(options)));
    expect(host.innerHTML).toBe("<!---->");
  });
});
