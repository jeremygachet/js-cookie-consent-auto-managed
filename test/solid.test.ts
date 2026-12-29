import { createMemo, createRoot, flush, Show } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConsentSignal } from "../src/adapters/solid.js";
import type { Declaration } from "../src/core/types.js";
import { createCookieConsent } from "../src/setup.js";
import { has, quiet, reset } from "./helpers.js";

// Node resolves solid-js to its server build: use the one browsers get.
// @ts-expect-error the built file has no type declarations of its own
vi.mock("solid-js", () => import("../node_modules/solid-js/dist/solid.dev.js"));

const registry: Declaration[] = [
  { name: "_ga", category: "analytics" },
  { name: "_fbp", category: "marketing", vendor: "Meta" },
];
const options = { registry, banner: false as const };
let dispose: (() => void) | undefined;

function running(): boolean {
  document.cookie = "_ga=probe";
  const blocked = !has("_ga");
  document.cookie = "_ga=; max-age=0";
  return blocked;
}
/** Creates the signals under a fresh owner, like a component would. */
function mount(source?: Parameters<typeof createConsentSignal>[0]) {
  return createRoot((stop) => {
    dispose = stop;
    const signal = createConsentSignal(source);
    const view = createMemo(() =>
      Show({
        get when() {
          return signal.allows("marketing", "Meta");
        },
        children: "yes",
        fallback: "no",
      }),
    );
    return { ...signal, gate: () => (view() as unknown as () => string)() };
  });
}
function act(change?: () => void): void {
  change?.();
  flush();
}

beforeEach(() => void quiet());
afterEach(() => {
  dispose?.();
  dispose = undefined;
  reset();
});

describe("createConsentSignal", () => {
  it("starts after mount, follows choices and stops what it created", () => {
    const { state, gate, consent } = mount(options);
    expect(running()).toBe(false);
    act();
    expect(running()).toBe(true);
    expect(state().status).toBe("undecided");
    expect(gate()).toBe("no");
    act(() => consent.acceptAll());
    expect(state().status).toBe("decided");
    expect(gate()).toBe("yes");
    act(() => consent.refuseAll());
    expect(gate()).toBe("no");
    dispose!();
    expect(running()).toBe(false);
  });

  it("works without options", () => {
    mount();
    act();
    expect(document.querySelector("[data-consent-host]")).not.toBeNull();
  });

  it("leaves a consent it was given running", () => {
    const existing = createCookieConsent(options);
    const { consent } = mount(existing);
    act();
    expect(consent).toBe(existing);
    dispose!();
    expect(running()).toBe(true);
    existing.stop();
  });

  it("never starts when the owner is disposed before mounting", () => {
    mount(options);
    dispose!();
    act();
    expect(running()).toBe(false);
  });
});
