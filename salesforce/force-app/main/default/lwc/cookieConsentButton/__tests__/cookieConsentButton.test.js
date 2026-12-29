import { createElement } from "lwc";
import CookieConsentButton from "c/cookieConsentButton";

const CHANGE = "cookie-consent:change";
const COMMAND = "cookie-consent:command";

const emit = (analytics, status = "decided") =>
  document.dispatchEvent(
    new CustomEvent(CHANGE, {
      detail: {
        status,
        needsPrompt: status === "undecided",
        allowed: { necessary: true, functional: false, analytics, marketing: false }
      }
    })
  );

describe("c-cookie-consent-button", () => {
  let commands;
  let consents;
  const onCommand = (event) => commands.push(JSON.parse(event.detail));
  const onConsent = (event) => consents.push({ detail: event.detail, bubbles: event.bubbles, composed: event.composed });

  beforeEach(() => {
    commands = [];
    consents = [];
    document.addEventListener(COMMAND, onCommand);
    document.addEventListener("experience_interaction", onConsent);
  });
  afterEach(() => {
    while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
    document.removeEventListener(COMMAND, onCommand);
    document.removeEventListener("experience_interaction", onConsent);
  });

  const mount = (props = {}) => {
    const element = createElement("c-cookie-consent-button", { is: CookieConsentButton });
    Object.assign(element, props);
    document.body.appendChild(element);
    return element;
  };
  const button = (element) => element.shadowRoot.querySelector("button");
  const values = () => consents.map((c) => c.detail.value);

  it("is a plain button that announces a dialog", () => {
    const element = mount();
    expect(button(element).type).toBe("button");
    expect(button(element).getAttribute("aria-haspopup")).toBe("dialog");
    expect(button(element).textContent).toBe("Manage cookies");
  });

  it("shows the given label", () => {
    expect(button(mount({ label: "Gérer les cookies" })).textContent).toBe("Gérer les cookies");
  });

  it("opens the preferences on click", () => {
    const element = mount();
    commands = [];
    button(element).click();
    expect(commands).toEqual([{ action: "open" }]);
  });

  it("does not listen or forward anything by default", () => {
    mount();
    emit(true);
    expect(commands).toEqual([]);
    expect(consents).toEqual([]);
  });

  it("forwards a decision to Salesforce with set-consent", () => {
    mount({ forwardConsent: true });
    emit(true);
    expect(consents).toEqual([{ detail: { name: "set-consent", value: true }, bubbles: true, composed: true }]);
  });

  it("forwards nothing before a decision exists", () => {
    mount({ forwardConsent: true });
    emit(false, "undecided");
    expect(consents).toEqual([]);
  });

  it("forwards only when the value changes", () => {
    mount({ forwardConsent: true });
    emit(false);
    emit(false);
    emit(true);
    emit(true);
    expect(values()).toEqual([false, true]);
  });

  it("forwards a withdrawal of what it had allowed", () => {
    mount({ forwardConsent: true });
    emit(true);
    emit(false, "undecided");
    expect(values()).toEqual([true, false]);
  });

  it("stops forwarding once removed", () => {
    const element = mount({ forwardConsent: true });
    document.body.removeChild(element);
    emit(true);
    expect(consents).toEqual([]);
  });

  it("follows a checkbox changed after insertion", async () => {
    const element = mount();
    element.forwardConsent = true;
    element.forwardConsent = true;
    emit(true);
    expect(values()).toEqual([true]);
    element.forwardConsent = false;
    emit(false);
    expect(values()).toEqual([true]);
    expect(element.forwardConsent).toBe(false);
  });
});
