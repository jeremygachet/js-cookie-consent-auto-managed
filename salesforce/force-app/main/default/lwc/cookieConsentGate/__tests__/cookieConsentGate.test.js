import { createElement } from "lwc";
import CookieConsentGate from "c/cookieConsentGate";

const CHANGE = "cookie-consent:change";
const COMMAND = "cookie-consent:command";

const emit = (allowed) =>
  document.dispatchEvent(
    new CustomEvent(CHANGE, {
      detail: { status: "decided", needsPrompt: false, allowed: { necessary: true, ...allowed } }
    })
  );

describe("c-cookie-consent-gate", () => {
  afterEach(() => {
    while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
  });

  const mount = (category) => {
    const element = createElement("c-cookie-consent-gate", { is: CookieConsentGate });
    if (category !== undefined) element.category = category;
    document.body.appendChild(element);
    return element;
  };
  const slot = (element) => element.shadowRoot.querySelector("slot");
  const shown = (element) => (slot(element).name === "fallback" ? "fallback" : "content");

  it("refuses while nothing answers", () => {
    expect(shown(mount("analytics"))).toBe("fallback");
  });

  it("shows the content only while the category is allowed", async () => {
    const element = mount("analytics");
    emit({ analytics: true });
    await Promise.resolve();
    expect(shown(element)).toBe("content");
    emit({ analytics: false, marketing: true });
    await Promise.resolve();
    expect(shown(element)).toBe("fallback");
  });

  it("uses the answer to its own state request", () => {
    const answer = () => emit({ marketing: true });
    document.addEventListener(COMMAND, answer);
    const element = mount("marketing");
    document.removeEventListener(COMMAND, answer);
    expect(element.category).toBe("marketing");
    expect(shown(element)).toBe("content");
  });

  it("follows a change of category", async () => {
    const element = mount("analytics");
    emit({ functional: true, analytics: false });
    element.category = "functional";
    await Promise.resolve();
    expect(shown(element)).toBe("content");
  });

  it.each(["", "unclassified", "toString"])("refuses the category %p", async (category) => {
    const element = mount(category);
    emit({ functional: true, analytics: true, marketing: true });
    await Promise.resolve();
    expect(shown(element)).toBe("fallback");
  });

  it("renders a single slot at a time", async () => {
    const element = mount("analytics");
    emit({ analytics: true });
    await Promise.resolve();
    expect(element.shadowRoot.querySelectorAll("slot")).toHaveLength(1);
  });

  it("stops listening once removed and refuses again until answered", async () => {
    const element = mount("analytics");
    emit({ analytics: true });
    document.body.removeChild(element);
    emit({ analytics: false });
    document.body.appendChild(element);
    await Promise.resolve();
    expect(shown(element)).toBe("fallback");
  });
});
