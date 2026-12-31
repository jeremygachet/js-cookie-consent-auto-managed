import type { ConsentState } from "./types.js";

/** What the server renders, and therefore what the browser must render while it hydrates. */
export const SERVER_STATE: ConsentState = Object.freeze({
  status: "undecided",
  choices: Object.freeze({}),
  entries: Object.freeze([]),
  needsPrompt: false,
  open: false,
});
