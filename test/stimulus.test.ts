import { afterEach, describe, expect, it, vi } from "vitest";
import { createConsentController } from "../src/adapters/stimulus.js";
import type { Declaration } from "../src/core/types.js";
import { make, reset } from "./helpers.js";

afterEach(reset);
const registry: Declaration[] = [{ name: "_ga", category: "analytics" }];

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
