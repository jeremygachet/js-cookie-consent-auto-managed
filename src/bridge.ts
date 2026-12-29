import type { Choices, Consent } from "./core/types.js";

/** Fired on `document` after each change. Its `detail` is a {@link ConsentMessage}. */
export const CHANGE_EVENT = "cookie-consent:change";
/** Listened to on `document`. Its `detail` is a {@link ConsentCommand}. */
export const COMMAND_EVENT = "cookie-consent:command";

/** Plain data sent to code that cannot reach the consent object. */
export interface ConsentMessage {
  status: "undecided" | "decided";
  needsPrompt: boolean;
  /** Effective permission of each category. */
  allowed: { necessary: true; functional: boolean; analytics: boolean; marketing: boolean };
}

/** What isolated code can ask for. `state` only asks for the current message again. */
export type ConsentCommand =
  | { action: "state" | "open" | "close" | "acceptAll" | "refuseAll" }
  | { action: "save"; choices: Choices };

/**
 * Connects the consent object to `document` events, for code that runs in another scope: a Salesforce Lightning
 * web component, a web component, a tag manager.
 *
 * @returns A function that disconnects it.
 */
export function connectEvents(consent: Consent): () => void {
  if (typeof document === "undefined") return () => {};
  let sent = "";

  function send(force: boolean): void {
    const { status, needsPrompt } = consent.state;
    const detail: ConsentMessage = {
      status,
      needsPrompt,
      allowed: {
        necessary: true,
        functional: consent.allows("functional"),
        analytics: consent.allows("analytics"),
        marketing: consent.allows("marketing"),
      },
    };
    const message = JSON.stringify(detail);
    if (!force && message === sent) return;
    sent = message;
    document.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail }));
  }

  function receive(event: Event): void {
    const command = (event as CustomEvent<ConsentCommand | undefined>).detail;
    if (command?.action === "state") send(true);
    else if (command?.action === "save") consent.save({ ...command.choices });
    else if (command?.action === "open") consent.open();
    else if (command?.action === "close") consent.close();
    else if (command?.action === "acceptAll") consent.acceptAll();
    else if (command?.action === "refuseAll") consent.refuseAll();
  }

  document.addEventListener(COMMAND_EVENT, receive);
  const unsubscribe = consent.subscribe(() => send(false));
  return () => {
    unsubscribe();
    document.removeEventListener(COMMAND_EVENT, receive);
  };
}
