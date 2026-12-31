import { afterEach, describe, expect, it, vi } from "vitest";
import type { Declaration } from "../src/core/types.js";
import { make, reset } from "./helpers.js";

afterEach(reset);

const registry: Declaration[] = [{ name: "t", category: "analytics", vendor: "T", hosts: ["tracker.test"] }];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  document.body.append(e);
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

describe("edges", () => {
  const src = (type: { prototype: Element }) => Object.getOwnPropertyDescriptor(type.prototype, "src")!;

  it("lets an address without a host, an empty one and an accepted one through", () => {
    const c = make({ registry }).start();
    for (const url of ["data:image/gif;base64,AA==", "", "http://[bad"]) {
      const image = el("img");
      image.setAttribute("src", url);
      expect(image.getAttribute("src")).toBe(url);
    }
    c.acceptAll();
    const image = el("img");
    image.src = "https://tracker.test/p.gif";
    expect(image.getAttribute("src")).toBe("https://tracker.test/p.gif");
  });
  it("ignores markup with a category that does not exist", () => {
    document.body.innerHTML = '<img data-consent="oops" data-src="/a.png">';
    make({ registry }).start().acceptAll();
    expect(document.querySelector("img")!.hasAttribute("src")).toBe(false);
  });
  it("activates markup without autoBlock, and gives a script its real type", () => {
    document.body.innerHTML =
      '<script type="text/plain" data-type="module" data-consent="analytics" data-src="/m.js"></script>' +
      '<img data-consent="analytics" data-src="/a.png">';
    make({ registry, autoBlock: false }).start().save({ analytics: true });
    expect(document.querySelector("img")!.getAttribute("src")).toBe("/a.png");
    expect(document.querySelector("script")!.type).toBe("module");
  });
  it("waits for the document, unless stopped meanwhile", () => {
    const loading = vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    document.body.innerHTML = '<img data-consent="necessary" data-src="/a.png">';
    const image = document.querySelector("img")!;
    const c = make({ registry }).start();
    c.stop();
    document.dispatchEvent(new Event("DOMContentLoaded"));
    expect(image.hasAttribute("src")).toBe(false);
    c.start();
    expect(image.hasAttribute("src")).toBe(false);
    loading.mockRestore();
    document.dispatchEvent(new Event("DOMContentLoaded"));
    expect(image.getAttribute("src")).toBe("/a.png");
  });
  it("leaves alone the patches others put on top", () => {
    const image = src(HTMLImageElement);
    const setAttribute = Element.prototype.setAttribute;
    const c = make({ registry }).start();
    const set = () => {};
    const theirs = () => {};
    Object.defineProperty(HTMLImageElement.prototype, "src", { ...image, set });
    Element.prototype.setAttribute = theirs;
    c.stop();
    expect(src(HTMLImageElement).set).toBe(set);
    expect(Element.prototype.setAttribute).toBe(theirs);
    Object.defineProperty(HTMLImageElement.prototype, "src", image);
    Element.prototype.setAttribute = setAttribute;
  });
  it("works where src has no setter to patch", () => {
    const image = src(HTMLImageElement);
    Object.defineProperty(HTMLImageElement.prototype, "src", { configurable: true, get: () => "", set: undefined });
    expect(() => make({ registry }).start().stop()).not.toThrow();
    Object.defineProperty(HTMLImageElement.prototype, "src", image);
  });
});
