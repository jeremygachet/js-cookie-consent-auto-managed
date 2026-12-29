import { act, createElement as h, type ReactNode, StrictMode, useEffect, useLayoutEffect } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsentGate, ConsentProvider, type ConsentProviderProps, useCookieConsent } from "../src/adapters/react.js";
import type { Declaration } from "../src/core/types.js";
import { createCookieConsent } from "../src/setup.js";
import { has, quiet, reset } from "./helpers.js";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const registry: Declaration[] = [
  { name: "_ga", category: "analytics" },
  { name: "_fbp", category: "marketing", vendor: "Meta" },
];
const options = { registry, banner: false as const };

let root: Root | undefined;
let api: ReturnType<typeof useCookieConsent>;

const Probe = (): ReactNode => {
  api = useCookieConsent();
  return h("p", null, `${api.state.status} ${api.allows("analytics")}`);
};
const app = (props: ConsentProviderProps["options"], ...children: ReactNode[]) =>
  h(ConsentProvider, { options: props }, ...(children.length ? children : [h(Probe, { key: "probe" })]));
const container = () => document.body.appendChild(document.createElement("div"));
async function render(node: ReactNode) {
  const host = container();
  root = createRoot(host);
  await act(async () => root!.render(node));
  return host;
}
const unmount = () => act(async () => root!.unmount());
/** Whether refused writes are being blocked, which tells whether the consent is running. */
function running(): boolean {
  document.cookie = "_ga=probe";
  const blocked = !has("_ga");
  document.cookie = "_ga=; max-age=0";
  return blocked;
}
/** Renders like a server would: no `window`. */
function onServer(node: ReactNode): string {
  vi.stubGlobal("window", undefined);
  try {
    return renderToString(node);
  } finally {
    vi.unstubAllGlobals();
  }
}

beforeEach(() => void quiet());
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  reset();
});

describe("ConsentProvider", () => {
  it("creates, starts, follows choices and stops what it created", async () => {
    const host = await render(app(options));
    expect(host.textContent).toBe("undecided false");
    expect(running()).toBe(true);
    await act(async () => api.consent.acceptAll());
    expect(host.textContent).toBe("decided true");
    await act(async () => api.consent.refuseAll());
    expect(host.textContent).toBe("decided false");
    await unmount();
    expect(running()).toBe(false);
  });

  it("works without options and shows the banner", async () => {
    await render(h(ConsentProvider, null, h(Probe)));
    expect(document.querySelector("[data-consent-host]")).not.toBeNull();
    await unmount();
    expect(document.querySelector("[data-consent-host]")).toBeNull();
  });

  it("leaves a consent it was given running", async () => {
    const consent = createCookieConsent(options).start();
    await render(app(consent));
    expect(api.consent).toBe(consent);
    await unmount();
    expect(running()).toBe(true);
    consent.stop();
  });

  it("starts a given consent that was not started yet, and still leaves it to its owner", async () => {
    const consent = createCookieConsent(options);
    await render(app(consent));
    expect(running()).toBe(true);
    await unmount();
    expect(running()).toBe(true);
    consent.stop();
  });

  it("survives the double effects of StrictMode", async () => {
    const host = await render(h(StrictMode, null, app(options)));
    expect(running()).toBe(true);
    await act(async () => api.consent.acceptAll());
    expect(host.textContent).toBe("decided true");
    await unmount();
    expect(running()).toBe(false);
  });

  it("reads its options once", async () => {
    await render(app(options));
    const first = api.consent;
    await act(async () => root!.render(app({ banner: false })));
    expect(api.consent).toBe(first);
  });

  it("is already blocking when the effects of its children run", async () => {
    let written: boolean | undefined;
    const Tracker = () => {
      useEffect(() => {
        document.cookie = "_ga=1";
        written = has("_ga");
      }, []);
      return null;
    };
    await render(app(options, h(Tracker)));
    expect(written).toBe(false);
  });

  it("blocks even layout effects when given a consent started in the entry file", async () => {
    let written: boolean | undefined;
    const Tracker = () => {
      useLayoutEffect(() => {
        document.cookie = "_ga=1";
        written = has("_ga");
      }, []);
      return null;
    };
    const consent = createCookieConsent(options).start();
    await render(app(consent, h(Tracker)));
    expect(written).toBe(false);
    consent.stop();
  });
});

describe("server rendering", () => {
  it("renders the refused state without starting anything", () => {
    expect(onServer(app(options))).toBe("<p>undecided false</p>");
    expect(running()).toBe(false);
  });

  it("allows only necessary", () => {
    const Both = () => {
      const { allows } = useCookieConsent();
      return h("p", null, `${allows("necessary")} ${allows("marketing", "Meta")}`);
    };
    expect(onServer(app(options, h(Both)))).toBe("<p>true false</p>");
  });

  it("hydrates without mismatch when the visitor already accepted", async () => {
    const tree = app(options, h(Probe), h(ConsentGate, { category: "analytics", fallback: h("i", null, "no") }, h("b", null, "yes")));
    const host = container();
    host.innerHTML = onServer(tree);
    const consent = createCookieConsent(options).start();
    consent.acceptAll();
    const errors = vi.fn();
    const hydrated = app(consent, h(Probe), h(ConsentGate, { category: "analytics", fallback: h("i", null, "no") }, h("b", null, "yes")));
    await act(async () => {
      root = hydrateRoot(host, hydrated, { onRecoverableError: errors });
    });
    expect(errors).not.toHaveBeenCalled();
    expect(host.innerHTML).toBe("<p>decided true</p><b>yes</b>");
    consent.stop();
  });
});

describe("useCookieConsent", () => {
  it("throws outside the provider", () => {
    expect(() => renderToString(h(Probe))).toThrow("inside <ConsentProvider>");
  });

  it("keeps the same value and functions until the state changes", async () => {
    const consent = createCookieConsent(options).start();
    await render(app(consent));
    const first = api;
    await act(async () => root!.render(app(consent)));
    expect(api).toBe(first);
    await act(async () => consent.acceptAll());
    expect(api).not.toBe(first);
    expect(api.allows).not.toBe(first.allows);
    consent.stop();
  });
});

describe("ConsentGate", () => {
  it("renders children only while the category and vendor are allowed", async () => {
    const consent = createCookieConsent(options).start();
    const host = await render(app(consent, h(ConsentGate, { category: "marketing", vendor: "Meta", fallback: "no" }, "yes")));
    expect(host.textContent).toBe("no");
    await act(async () => consent.acceptAll());
    expect(host.textContent).toBe("yes");
    await act(async () => consent.refuseAll());
    expect(host.textContent).toBe("no");
    consent.stop();
  });

  it("renders nothing by default", async () => {
    const host = await render(app(options, h(ConsentGate, { category: "marketing" }, "yes")));
    expect(host.textContent).toBe("");
  });
});
