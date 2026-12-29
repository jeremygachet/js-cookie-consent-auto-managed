import { connect, send } from "c/cookieConsentEvents";

const CHANGE = "cookie-consent:change";
const COMMAND = "cookie-consent:command";

const message = (analytics = false) => ({
  status: "decided",
  needsPrompt: false,
  allowed: { necessary: true, functional: false, analytics, marketing: false }
});

const emit = (detail) => document.dispatchEvent(new CustomEvent(CHANGE, { detail }));

describe("c-cookie-consent-events", () => {
  let commands;
  const record = (event) => commands.push(JSON.parse(event.detail));
  let disconnects;

  beforeEach(() => {
    commands = [];
    disconnects = [];
    document.addEventListener(COMMAND, record);
  });
  afterEach(() => {
    disconnects.forEach((fn) => fn());
    document.removeEventListener(COMMAND, record);
  });

  const listen = () => {
    const listener = jest.fn();
    disconnects.push(connect(listener));
    return listener;
  };

  it("asks for the current state when connecting", () => {
    listen();
    expect(commands).toEqual([{ action: "state" }]);
  });

  it("hears an answer given synchronously to that request", () => {
    const answer = () => emit(message(true));
    document.addEventListener(COMMAND, answer);
    const listener = listen();
    document.removeEventListener(COMMAND, answer);
    expect(listener).toHaveBeenCalledWith(message(true));
  });

  it("passes later changes to the listener until disconnected", () => {
    const listener = listen();
    emit(message());
    disconnects[0]();
    emit(message(true));
    expect(listener.mock.calls).toEqual([[message()]]);
  });

  it("accepts a detail serialized as JSON", () => {
    const listener = listen();
    emit(JSON.stringify(message(true)));
    expect(listener).toHaveBeenCalledWith(message(true));
  });

  it.each([null, undefined, 42, "not json", "null", {}, { allowed: null }])(
    "ignores the unreadable detail %p",
    (detail) => {
      const listener = listen();
      emit(detail);
      expect(listener).not.toHaveBeenCalled();
    }
  );

  it("sends a command without choices", () => {
    send("open");
    expect(commands).toEqual([{ action: "open" }]);
  });

  it("sends the choices to save", () => {
    send("save", { analytics: true });
    expect(commands).toEqual([{ action: "save", choices: { analytics: true } }]);
  });
});
