import { afterEach, describe, expect, it, vi } from "vitest";
import { CHANGE_EVENT, COMMAND_EVENT, connectEvents, type ConsentCommand, type ConsentMessage } from "../src/bridge.js";
import type { Consent } from "../src/core/types.js";
import { type CookieConsentOptions, createCookieConsent } from "../src/setup.js";
import { reset } from "./helpers.js";

let consent: Consent;
const messages: ConsentMessage[] = [];
const record = (event: Event) => messages.push(JSON.parse((event as CustomEvent<string>).detail));
const command = (detail?: ConsentCommand | string) => document.dispatchEvent(new CustomEvent(COMMAND_EVENT, { detail }));
const host = () => document.querySelector("[data-consent-host]");
const setup = (options: CookieConsentOptions = {}) => {
  consent = createCookieConsent({ registry: [{ name: "_ga", category: "analytics" }], ...options });
  return consent;
};

afterEach(() => {
  consent.stop();
  document.removeEventListener(CHANGE_EVENT, record);
  messages.length = 0;
  reset();
});

describe("createCookieConsent", () => {
  it("does nothing before start, then turns everything on and off, twice if asked", () => {
    setup();
    expect(host()).toBeNull();
    expect(consent.start()).toBe(consent);
    consent.start();
    expect(document.querySelectorAll("[data-consent-host]")).toHaveLength(1);
    document.cookie = "_ga=1";
    expect(document.cookie).toBe("");
    consent.stop();
    expect(host()).toBeNull();
    document.cookie = "_ga=1";
    expect(document.cookie).toBe("_ga=1");
    consent.start();
    expect(host()).not.toBeNull();
    expect(document.cookie).toBe("");
  });

  it("works without the banner and without options", () => {
    setup({ banner: false }).start();
    expect(host()).toBeNull();
    consent.stop();
    consent = createCookieConsent();
    consent.start();
    expect(host()).not.toBeNull();
  });
});

describe("document events", () => {
  it("announces the permissions once per change", () => {
    document.addEventListener(CHANGE_EVENT, record);
    setup().start();
    consent.open();
    consent.save({ analytics: true });
    expect(messages).toEqual([
      { status: "undecided", needsPrompt: true, allowed: { necessary: true, functional: false, analytics: false, marketing: false } },
      { status: "decided", needsPrompt: false, allowed: { necessary: true, functional: false, analytics: true, marketing: false } },
    ]);
    command({ action: "state" });
    expect(messages).toHaveLength(3);
  });

  it("obeys commands, and ignores the ones it does not know", () => {
    setup().start();
    command({ action: "open" });
    expect(consent.state.open).toBe(true);
    command({ action: "close" });
    expect(consent.state.open).toBe(false);
    command({ action: "acceptAll" });
    expect(consent.allows("analytics")).toBe(true);
    command(JSON.stringify({ action: "refuseAll" }));
    expect(consent.allows("analytics")).toBe(false);
    command({ action: "save", choices: { analytics: true } });
    expect(consent.allows("analytics")).toBe(true);
    command();
    command("{oops");
    command({ action: "explode" } as never);
    expect(consent.allows("analytics")).toBe(true);
    consent.stop();
    command({ action: "refuseAll" });
    expect(consent.allows("analytics")).toBe(true);
  });

  it("does nothing on a server", () => {
    setup();
    vi.stubGlobal("document", undefined);
    const disconnect = connectEvents(consent);
    vi.unstubAllGlobals();
    expect(disconnect()).toBeUndefined();
  });
});
