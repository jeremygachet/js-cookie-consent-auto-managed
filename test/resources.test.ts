import { afterEach, describe, expect, it, vi } from "vitest";
import type { Declaration } from "../src/core/types.js";
import { make, reset } from "./helpers.js";

afterEach(reset);

const registry: Declaration[] = [{ name: "t", category: "analytics", vendor: "T", hosts: ["tracker.test"] }];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

describe("autoBlock", () => {
  it.each(["script", "iframe", "img"] as const)("holds a %s from a known host until consent", (tag) => {
    const c = make({ registry }).start();
    const a = el(tag);
    a.src = "http://cdn.tracker.test/x";
    const b = el(tag);
    b.setAttribute("SRC", "//tracker.test/y");
    expect([a.getAttribute("src"), b.getAttribute("src")]).toEqual([null, null]);
    expect(c.state.needsPrompt).toBe(true);
    expect(c.state.entries.some((e) => e.kind === "resource" && e.name === "cdn.tracker.test" && e.blocked)).toBe(true);
    c.acceptAll();
    expect(a.getAttribute("src")).toBe("http://cdn.tracker.test/x");
    expect(b.getAttribute("src")).toBe("//tracker.test/y");
  });
  it("leaves unknown, look-alike and necessary hosts alone", () => {
    make({ registry }).start();
    for (const url of ["https://nottracker.test/a", "https://tracker.test.evil.net/a", "https://js.stripe.com/v3", "/local.js"]) {
      const s = el("script");
      s.src = url;
      expect(s.getAttribute("src")).toBe(url);
    }
  });
  it("can be turned off, and does nothing in observe mode", () => {
    for (const options of [{ autoBlock: false }, { mode: "observe" as const }]) {
      const c = make({ registry, ...options }).start();
      const s = el("img");
      s.src = "https://tracker.test/p.gif";
      expect(s.getAttribute("src")).toBeTruthy();
      c.stop();
    }
  });
});

describe("declarative markup", () => {
  it("activates inline scripts in order, once, keeping the nonce", () => {
    document.body.innerHTML =
      '<script type="text/plain" data-consent="analytics" data-consent-vendor="G" nonce="n1">window.__a=1</script>' +
      '<iframe data-consent="marketing" data-src="https://example.org/v"></iframe>';
    const c = make({}).start();
    expect(c.state.needsPrompt).toBe(true);
    expect(document.querySelector("iframe")!.getAttribute("src")).toBeNull();
    c.save({ analytics: true });
    const script = document.querySelector("script")!;
    expect(script.getAttribute("type")).toBeNull();
    expect(script.textContent).toBe("window.__a=1");
    expect(script.nonce).toBe("n1");
    expect(document.querySelector("iframe")!.getAttribute("src")).toBeNull();
    c.acceptAll();
    expect(document.querySelector("iframe")!.getAttribute("src")).toBe("https://example.org/v");
    expect(document.querySelector("script")).toBe(script);
  });
  it("waits for an external script before the next one", () => {
    document.body.innerHTML =
      '<script type="text/plain" data-consent="necessary" data-src="/one.js"></script>' +
      '<script type="text/plain" data-consent="necessary">2</script>';
    make({}).start();
    const [one, two] = document.querySelectorAll("script");
    expect(one!.getAttribute("src")).toBe("/one.js");
    expect(two!.getAttribute("type")).toBe("text/plain");
    one!.dispatchEvent(new Event("load"));
    expect(document.querySelectorAll("script")[1]!.getAttribute("type")).toBeNull();
  });
  it("finds elements added later", async () => {
    const c = make({}).start();
    c.acceptAll();
    const holder = el("div");
    holder.innerHTML = '<img data-consent="necessary" data-src="/p.gif">';
    document.body.append(holder);
    await vi.waitFor(() => expect(holder.querySelector("img")!.getAttribute("src")).toBe("/p.gif"));
  });
});

describe("restart", () => {
  it("still releases what was held before stop()", () => {
    const c = make({ registry }).start();
    const img = el("img");
    img.src = "https://tracker.test/p.gif";
    c.stop();
    expect(img.getAttribute("src")).toBeNull();
    c.start().acceptAll();
    expect(img.getAttribute("src")).toBe("https://tracker.test/p.gif");
  });
});
