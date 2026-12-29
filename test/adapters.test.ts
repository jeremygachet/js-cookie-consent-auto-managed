import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { ConsentGate, useConsent as useReact } from "../src/adapters/react.js";
import { createConsentController } from "../src/adapters/stimulus.js";
import { useConsent as useVue } from "../src/adapters/vue.js";
import type { Declaration } from "../src/core/types.js";
import { make, reset } from "./helpers.js";

afterEach(reset);
const registry: Declaration[] = [{ name: "_ga", category: "analytics" }];
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("react", () => {
  it("re-renders on change and gates children", async () => {
    const consent = make({ registry }).start();
    const Status = () => createElement("b", null, useReact(consent).status);
    const node = document.createElement("div");
    const app = createRoot(node);
    await act(async () => app.render(createElement("div", null, createElement(Status), createElement(ConsentGate, { consent, category: "analytics", fallback: "no" }, "yes"))));
    expect(node.textContent).toBe("undecidedno");
    await act(async () => consent.acceptAll());
    expect(node.textContent).toBe("decidedyes");
    await act(async () => app.unmount());
  });
  it("renders on the server", () => {
    const consent = make({ registry });
    expect(renderToString(createElement(ConsentGate, { consent, category: "analytics", fallback: "no" }, "yes"))).toBe("no");
  });
});

describe("vue", () => {
  it("follows the state until the scope stops", () => {
    const consent = make({ registry }).start();
    const scope = effectScope();
    const state = scope.run(() => useVue(consent))!;
    expect(state.value.status).toBe("undecided");
    consent.acceptAll();
    expect(state.value.status).toBe("decided");
    scope.stop();
    consent.open();
    expect(state.value.open).toBe(false);
  });
});

describe("stimulus", () => {
  it("builds a controller with consent actions", () => {
    class Base {}
    const consent = make({ registry }).start();
    const open = vi.spyOn(consent, "open");
    const Controller = createConsentController(Base, consent);
    const c = new Controller();
    c.open({ preventDefault: vi.fn() } as unknown as Event);
    expect(open).toHaveBeenCalled();
    c.acceptAll();
    expect(consent.state.choices.analytics).toBe(true);
    c.refuseAll();
    expect(consent.state.choices.analytics).toBe(false);
  });
});
