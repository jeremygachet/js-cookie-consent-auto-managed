# Changelog

This project follows [Semantic Versioning](https://semver.org/).

## 1.0.0 (2026-12-29)

First public version.

- Detects writes to cookies, `localStorage` and `sessionStorage`, classifies them, blocks and deletes what is not accepted.
- Unknown names are refused. A known technical cookie is only suggested as necessary: the site has to declare it.
- Choices kept in local storage, with an optional endpoint that receives each one and retries after a failure.
- Six animated templates, 21 CSS variables, light and dark, English, French, German, Spanish and Italian.
- Adapters for React, Vue, Svelte, Angular, Solid and Stimulus, and Lightning web components for Salesforce.
- Holds third-party scripts, iframes and images until consent.
- Express/Connect middleware for `HttpOnly` cookies, and a scanner for CI.
