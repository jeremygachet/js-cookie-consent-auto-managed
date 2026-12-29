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
