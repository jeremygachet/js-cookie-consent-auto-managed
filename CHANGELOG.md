# Changelog

This project follows [Semantic Versioning](https://semver.org/).

## Unreleased

- Redrawn templates. `card`: finer edges and depth. `bar`: dark, in three columns on a large screen. `glass`: more transparent, takes the colours of the page. `center`: a bitten cookie, centred text. `paper`: a squared school notebook with its red margin. `arcade`: stepped pixel corners and a title bar.
- The purposes read as a small table, "Choose" is lighter than the two answers, and the banner and the panel fade out when they close.
- Default colours of every template but `card` and `center` changed. A site that only sets `--consent-accent` should check it against `--consent-accent-text`.
- Every button of the banner and of the preferences panel stays visible on small phones, in landscape and when zoomed: the text scrolls, the buttons do not.
- Refuse and accept share one row on phones, which makes the banner shorter. In landscape the three buttons do.
- The banner and the reopen button keep clear of the home indicator on pages that use `viewport-fit=cover`.
- The page no longer scrolls behind the panel when its end is reached.

## 1.0.0 (2026-12-29)

First public version.

- Detects writes to cookies, `localStorage` and `sessionStorage`, classifies them, blocks and deletes what is not accepted.
- Unknown names are refused. A known technical cookie is only suggested as necessary: the site has to declare it.
- Choices kept in local storage, with an optional endpoint that receives each one and retries after a failure.
- Six animated templates, 21 CSS variables, light and dark, English, French, German, Spanish and Italian.
- Adapters for React, Vue, Svelte, Angular, Solid and Stimulus, and Lightning web components for Salesforce.
- Holds third-party scripts, iframes and images until consent.
- Express/Connect middleware for `HttpOnly` cookies, and a scanner for CI.
