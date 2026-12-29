import { afterEach, describe, expect, it, vi } from "vitest";
import { createSafeStorage } from "../src/core/safe-storage.js";

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe("createSafeStorage", () => {
  it("uses local storage", () => {
    const storage = createSafeStorage();
    storage.set("a", "1");
    expect(localStorage.getItem("a")).toBe("1");
    expect(storage.get("a")).toBe("1");
  });
  it("falls back to memory when local storage is forbidden", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("denied"); });
    const storage = createSafeStorage();
    expect(storage.get("a")).toBeNull();
    storage.set("a", "1");
    expect(storage.get("a")).toBe("1");
  });
});
