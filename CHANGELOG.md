# Changelog

This project follows [Semantic Versioning](https://semver.org/).

## 1.3.0 (2026-12-31)

- `whenAllowed()` takes the vendor as its third argument, as `allows()` does. Without it, both now wait until every known
  vendor of the category is accepted: code no longer runs for a vendor that joined after the visitor said yes.
- The banner goes before the page while it has something to ask: the first press of Tab reaches it. `banner.place: "end"`
  gives the former position back.
- Records say what the visitor was shown: `notice` holds the language and the SHA-256 of the text. `notices(options)`
  lists the texts of a version of your site, and `setNotice()` serves interfaces of your own. Choices already recorded
  stay valid.
- The advertising cookies `__gads`, `__gpi`, `__gpi_optout`, `__eoi` and `GED_PLAYLIST_ACTIVITY` of Google are recognised.
- Tested in Firefox and WebKit too.
- Undeclared `localStorage` and `sessionStorage` entries that were already there, such as a saved game, are no longer
  deleted. New writes to them are still refused, and known trackers are still deleted.

## 1.2.0 (2026-12-31)

`V1.1` was the same code as `v1.0`.

Consent:

- A switch is no longer ticked in advance for an entry without a vendor that joined an accepted category.
- The exemption of one entry no longer covers the other entries of its vendor, and the panel shows a script that needs consent beside an exempt cookie.
- `save()` no longer accepts new vendors in a category left out of the call, and ignores answers that are not booleans.
- A choice too long for its storage no longer lets the former one come back on the next page.

Resources:

- An error on one element, under Trusted Types for example, no longer stops the interface or the other elements.
- A `nomodule` script, or one of a type the browser does not run, no longer blocks the next ones.
- Tracking images refused outside the page are no longer all sent on acceptance, nor kept without limit.
- An `iframe` or an `img` whose `data-src` changes loads its new address.

Theming:

- A template of your own is a name and some variables: `template` takes any name.
- 20 new variables, 41 in all: position, alignment, titles, buttons, focus ring, background image, panel size and entrances. Each one works in every template.
- `--consent-border-width` now works on the banner of `bar`, and `--consent-button-border-width` on `arcade`.

Server and scanner:

- The middleware spreads deletions over several responses, to stay under the header limit of proxies, and reports 100 unknown names at most.
- `scan` exits with 2 on an HTTP error, finds the Playwright of the project under `npx`, and `--accept` still reports violations on a page without an "Accept all" button.

Speed: classifications are remembered, which makes a check of the page about 4 times faster and a write about 2 times. The style sheets are minified.

## 1.0.0 (2026-12-30)

First public version.

- Detects writes to cookies, `localStorage` and `sessionStorage`, classifies them, blocks and deletes what is not accepted.
- Unknown names are refused. A known technical cookie is only suggested as necessary: the site has to declare it.
- Choices kept in local storage, with an optional endpoint that receives each one and retries after a failure.
- Six animated templates, 21 CSS variables, light and dark, English, French, German, Spanish and Italian.
- Adapters for React, Vue, Svelte, Angular, Solid and Stimulus, and Lightning web components for Salesforce.
- Holds third-party scripts, iframes and images until consent.
- Express/Connect middleware for `HttpOnly` cookies, and a scanner for CI.
- Redrawn templates. `card`: finer edges and depth. `bar`: dark, in three columns on a large screen. `glass`: more transparent, takes the colours of the page. `center`: a bitten cookie, centred text. `paper`: a squared school notebook with its red margin. `arcade`: stepped pixel corners and a title bar.
- The purposes read as a small table, "Choose" is lighter than the two answers, and the banner and the panel fade out when they close.
- Default colours of every template but `card` and `center` changed. A site that only sets `--consent-accent` should check it against `--consent-accent-text`.
- Every button of the banner and of the preferences panel stays visible on small phones, in landscape and when zoomed: the text scrolls, the buttons do not.
- Refuse and accept share one row on phones, which makes the banner shorter. In landscape the three buttons do.
- The banner and the reopen button keep clear of the home indicator on pages that use `viewport-fit=cover`.
- The page no longer scrolls behind the panel when its end is reached.
