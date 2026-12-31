import { createConsent } from "../core/consent.js";
import { sha256 } from "../core/sha256.js";
import type { Entry, Lang, LocalizedText } from "../core/types.js";
import type { CookieConsentOptions } from "../setup.js";
import { texts as builtIn, type Texts } from "./texts.js";

/** What a visitor can read in the banner and the panel, in one language. */
export interface Notice {
  /** Language of the text. */
  lang: Lang;
  /** SHA-256 of `text`, the one found in the records. */
  hash: string;
  /** The words of the interface, then the cookies your site declares. */
  text: string;
}

/** A text in the language of the interface. */
export const localize = (value: LocalizedText | undefined, lang: Lang): string =>
  typeof value === "string" ? value : (value?.[lang] ?? value?.en ?? "");

/**
 * The words of the interface and the declared entries, one per line. What was found in the browser of one visitor is
 * left out, so that everybody who was shown the same version gives the same text.
 */
export function noticeText(lang: Lang, words: Texts, privacyUrl: string | undefined, entries: readonly Entry[]): string {
  const declared = entries
    .filter((e) => e.source === "declared" && e.name === e.pattern)
    .map((e) => [e.category, e.name, e.vendor ?? "", localize(e.purpose, lang), localize(e.duration, lang)].join(" | "));
  return [
    ...Object.entries(words).map(([key, value]) => `${key}: ${value}`),
    `privacyUrl: ${privacyUrl ?? ""}`,
    "",
    // The same entry may be declared as a cookie and in a storage.
    ...new Set(declared),
  ].join("\n");
}

/**
 * The texts behind the `notice.hash` of the records. Call it with the options of `createCookieConsent` when you publish
 * your site, in Node or in a browser, and keep the result: it says what each visitor agreed to.
 *
 * @returns One notice per built-in language, or only the one of `banner.lang`. None with `banner: false`.
 */
export function notices(options: CookieConsentOptions = {}): Notice[] {
  const { banner = {}, registry, storage, storageKey, maxAgeDays } = options;
  if (!banner) return [];
  const { entries } = createConsent({ registry, storage, storageKey, maxAgeDays }).state;
  return (Object.keys(builtIn) as Lang[])
    .filter((lang) => !banner.lang || lang === banner.lang)
    .map((lang) => {
      const text = noticeText(lang, { ...builtIn[lang], ...banner.texts }, banner.privacyUrl, entries);
      return { lang, hash: sha256(text), text };
    });
}
