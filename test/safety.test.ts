import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { make, quiet, reset } from "./helpers.js";
import type { Declaration } from "../src/core/types.js";

const A: Declaration = { name: "a", category: "marketing", vendor: "A" };
const B: Declaration = { name: "b", category: "marketing", vendor: "B" };

/** Writes as a property, which nothing can intercept. */
const assign = (area: Storage, name: string, value: string) => void ((area as unknown as Record<string, string>)[name] = value);

function visibility(value: "hidden" | "visible") {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(value);
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(reset);
afterEach(reset);

describe("code waiting for consent", () => {
  it("runs for its own vendor only", () => {
    const c = make({ registry: [A] }).start();
    c.acceptAll();
    c.declare([B]);
    const a = vi.fn();
    const b = vi.fn();
    c.whenAllowed("marketing", a, "A");
    c.whenAllowed("marketing", b, "B");
    expect(a).toHaveBeenCalledOnce();
    expect(b).not.toHaveBeenCalled();
    c.acceptAll();
    expect(a).toHaveBeenCalledOnce();
    expect(b).toHaveBeenCalledOnce();
  });

  it("waits, without a vendor, until every vendor of the category has been accepted", () => {
    const c = make({ registry: [A] }).start();
    c.acceptAll();
    expect(c.allows("marketing")).toBe(true);
    c.declare([B]);
    const run = vi.fn();
    c.whenAllowed("marketing", run);
    expect(c.state.needsPrompt).toBe(true);
    expect(c.allows("marketing")).toBe(false);
    expect(run).not.toHaveBeenCalled();
    c.acceptAll();
    expect(c.allows("marketing")).toBe(true);
    expect(run).toHaveBeenCalledOnce();
  });

  it("is not held by an exempt entry nor by another category", () => {
    const c = make({ registry: [{ name: "m", category: "analytics", vendor: "M" }] }).start();
    c.acceptAll();
    c.declare([{ name: "e", category: "analytics", vendor: "E", exempt: true }, B]);
    expect(c.allows("analytics")).toBe(true);
  });
});

describe("storage entries nobody declared", () => {
  it("keeps the ones already there, and refuses to change them", () => {
    const warn = quiet();
    localStorage.setItem("saved-game", "level 9");
    sessionStorage.setItem("draft", "hello");
    const c = make().start();
    c.refuseAll();
    localStorage.setItem("saved-game", "level 0");
    visibility("hidden");
    expect(localStorage.getItem("saved-game")).toBe("level 9");
    expect(sessionStorage.getItem("draft")).toBe("hello");
    expect(c.state.entries.find((e) => e.name === "saved-game")).toMatchObject({ category: "unclassified", blocked: true });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"saved-game" was kept, but new writes are refused'));
  });

  it("still deletes known trackers, and entries declared later that are refused", () => {
    quiet();
    localStorage.setItem("_hjSession", "1");
    localStorage.setItem("theme", "dark");
    const c = make().start();
    expect(localStorage.getItem("_hjSession")).toBeNull();
    expect(localStorage.getItem("theme")).toBe("dark");
    c.declare([{ name: "theme", kind: "local", category: "functional" }]);
    expect(localStorage.getItem("theme")).toBeNull();
  });

  it("still deletes the ones this page adds without setItem", () => {
    quiet();
    make().start();
    assign(localStorage, "sneaky", "1");
    visibility("hidden");
    expect(localStorage.getItem("sneaky")).toBeNull();
  });

  it("keeps what a page without the module saved while this one was hidden", () => {
    quiet();
    make().start();
    visibility("hidden");
    assign(localStorage, "saved-game", "level 3");
    visibility("visible");
    visibility("hidden");
    expect(localStorage.getItem("saved-game")).toBe("level 3");
  });

  it("keeps what another tab writes, not what it deletes", () => {
    quiet();
    make().start();
    assign(localStorage, "saved-game", "level 3");
    window.dispatchEvent(new StorageEvent("storage", { key: "saved-game", newValue: "level 3" }));
    window.dispatchEvent(new StorageEvent("storage", { key: "gone", newValue: null }));
    assign(localStorage, "gone", "1");
    visibility("hidden");
    expect(localStorage.getItem("saved-game")).toBe("level 3");
    expect(localStorage.getItem("gone")).toBeNull();
  });

  it("survives a storage that is forbidden", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("denied"); });
    expect(() => make().start()).not.toThrow();
    vi.restoreAllMocks();
  });
});
