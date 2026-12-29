/**
 * Link between Lightning web components and the cookie consent script running in the page.
 *
 * Lightning Web Security keeps components away from the cookies and storage of the page, so they never
 * read the consent themselves: they only exchange `document` events with the script.
 *
 * @module c/cookieConsentEvents
 */

/** Fired on `document` by the script after each change. */
const CHANGE_EVENT = "cookie-consent:change";
/** Listened to on `document` by the script. */
const COMMAND_EVENT = "cookie-consent:command";

/**
 * @typedef {object} ConsentMessage
 * @property {"undecided"|"decided"} status Whether the visitor has made a choice.
 * @property {boolean} needsPrompt Whether the visitor still has to be asked.
 * @property {{necessary: true, functional: boolean, analytics: boolean, marketing: boolean}} allowed
 * Effective permission of each category.
 */

/**
 * Reads the detail of a change event, sent as JSON text.
 *
 * @param {unknown} detail Detail of the event.
 * @returns {ConsentMessage|null} The message, or null when it cannot be read.
 */
function read(detail) {
  try {
    const message = typeof detail === "string" ? JSON.parse(detail) : detail;
    return message?.allowed ? message : null;
  } catch {
    return null;
  }
}

/**
 * Sends a command to the consent script. Nothing happens when the script is not in the page.
 *
 * @param {"state"|"open"|"close"|"acceptAll"|"refuseAll"|"save"} action What to do.
 * @param {{functional?: boolean, analytics?: boolean, marketing?: boolean}} [choices] Choices of a `save`.
 */
export function send(action, choices) {
  // Text crosses the sandbox boundary, while an object may arrive as null.
  const detail = JSON.stringify({ action, choices });
  document.dispatchEvent(new CustomEvent(COMMAND_EVENT, { detail }));
}

/**
 * Listens to the consent and asks for its current state, so that a component loaded after the script
 * is informed too.
 *
 * @param {(message: ConsentMessage) => void} listener Called with each message.
 * @returns {() => void} Stops listening.
 */
export function connect(listener) {
  const receive = (event) => {
    const message = read(event.detail);
    if (message) listener(message);
  };
  document.addEventListener(CHANGE_EVENT, receive);
  send("state");
  return () => document.removeEventListener(CHANGE_EVENT, receive);
}
