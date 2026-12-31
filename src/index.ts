/**
 * Framework-free entry point.
 *
 * @packageDocumentation
 */
export { CHANGE_EVENT, COMMAND_EVENT, connectEvents, type ConsentCommand, type ConsentMessage } from "./bridge.js";
export { createConsent } from "./core/consent.js";
export { suggest } from "./core/registry.js";
export type * from "./core/types.js";
export { type CookieConsentOptions, createCookieConsent } from "./setup.js";
export { signatures } from "./signatures.js";
export { type Banner, type BannerOptions, mountBanner } from "./ui/banner.js";
export { type Notice, notices } from "./ui/notice.js";
export { type Template, TEMPLATES } from "./ui/templates.js";
export { type Texts, texts } from "./ui/texts.js";
