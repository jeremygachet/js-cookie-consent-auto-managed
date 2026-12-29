import { afterEach, describe, expect, it, vi } from "vitest";
import { installGuard } from "../src/core/guard.js";
import { has, reset } from "./helpers.js";

afterEach(reset);
const block = () => false;

describe("installGuard", () => {
  it("drops refused writes, lets deletions and reads through", () => {
    document.cookie = "kept=1";
    const seen: string[] = [];
    const g = installGuard((name, kind) => { seen.push(`${kind}:${name}`); return false; }, Date.now);
    document.cookie = "a=secret";
    localStorage.setItem("l", "v");
    sessionStorage.setItem("s", "v");
    expect(has("a")).toBe(false);
    expect(localStorage.getItem("l")).toBeNull();
    expect(sessionStorage.getItem("s")).toBeNull();
    expect(seen).toEqual(["cookie:a", "local:l", "session:s"]);
    expect(has("kept")).toBe(true);
    document.cookie = "kept=; max-age=0";
    expect(has("kept")).toBe(false);
    g.restore();
  });
  it("restores the natives", () => {
    const setItem = Storage.prototype.setItem;
    const set = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!.set;
    installGuard(block, Date.now).restore();
    expect(Storage.prototype.setItem).toBe(setItem);
    expect(Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!.set).toBe(set);
  });
  it("becomes a pass-through when someone patched on top, without undoing their patch", () => {
    const g = installGuard(block, Date.now);
    const ours = Storage.prototype.setItem;
    const theirs = function (this: Storage, k: string, v: string) { ours.call(this, k, v); };
    Storage.prototype.setItem = theirs;
    g.restore();
    expect(Storage.prototype.setItem).toBe(theirs);
    localStorage.setItem("x", "1");
    expect(localStorage.getItem("x")).toBe("1");
  });
  it("guards cookieStore.set in both forms, then restores it", async () => {
    const set = vi.fn(async () => {});
    const store = { set };
    vi.stubGlobal("cookieStore", store);
    const g = installGuard((name) => name === "ok", Date.now);
    await (store.set as Function)("no", "v");
    await (store.set as Function)({ name: "no", value: "v" });
    await (store.set as Function)("ok", "v");
    await (store.set as Function)({ name: "no", value: "", expires: 0 });
    expect(set).toHaveBeenCalledTimes(2);
    g.restore();
    expect(store.set).toBe(set);
    vi.unstubAllGlobals();
  });
});

describe("installGuard, edges", () => {
  const fakeStore = (set: unknown) => {
    const store = Object.create({ set }) as { set: (...args: unknown[]) => unknown };
    vi.stubGlobal("cookieStore", store);
    return store;
  };
  afterEach(() => vi.unstubAllGlobals());

  it("refuses, without breaking the page, when the decision fails", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const g = installGuard(() => { throw new Error("bug"); }, Date.now);
    document.cookie = "a=1";
    expect(has("a")).toBe(false);
    expect(error).toHaveBeenCalledOnce();
    g.restore();
  });
  it("ignores storages that are not the ones of the page, and forbidden ones", () => {
    const g = installGuard(block, Date.now);
    const other = Object.create(Storage.prototype) as Storage;
    // The native method rejects a foreign object: reaching it proves the guard let the call through.
    expect(() => other.setItem("a", "1")).toThrow("not a valid instance of Storage");
    const denied = vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("denied"); });
    expect(() => other.setItem("a", "1")).toThrow("not a valid instance of Storage");
    denied.mockRestore();
    g.restore();
  });
  it("works where cookies have no setter to patch", () => {
    const cookie = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
    Object.defineProperty(Document.prototype, "cookie", { configurable: true, get: () => "", set: undefined });
    const g = installGuard(block, Date.now);
    expect(() => g.writeCookie("a=1")).not.toThrow();
    g.restore();
    Object.defineProperty(Document.prototype, "cookie", cookie);
  });
  it("leaves alone the patches others put on top, and lets everything through once stopped", () => {
    const cookie = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
    const set = vi.fn(async () => {});
    const store = fakeStore(set);
    const g = installGuard(block, Date.now);
    const ours = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
    const theirs = function (this: Document, value: string) { ours.set!.call(this, value); };
    Object.defineProperty(Document.prototype, "cookie", { ...ours, set: theirs });
    const theirSet = () => Promise.resolve();
    store.set = theirSet;
    g.restore();
    expect(Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!.set).toBe(theirs);
    expect(store.set).toBe(theirSet);
    document.cookie = "after=1";
    expect(has("after")).toBe(true);
    Object.defineProperty(Document.prototype, "cookie", cookie);
  });
  it("filters the Cookie Store API and gives the inherited method back", async () => {
    const set = vi.fn(async () => {});
    const store = fakeStore(set);
    const g = installGuard((name) => name === "ok", () => 1000);
    await store.set("a", "1");
    await store.set({ name: "a", value: "1", maxAge: 5 });
    await store.set({ value: "1" });
    expect(set).not.toHaveBeenCalled();
    await store.set("ok", "1");
    await store.set({ name: "a", expires: 500 });
    await store.set({ name: "a", maxAge: 0 });
    expect(set).toHaveBeenCalledTimes(3);
    g.restore();
    expect(Object.hasOwn(store, "set")).toBe(false);
    expect(store.set).toBe(set);
  });
});
