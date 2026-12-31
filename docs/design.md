# Design notes

A framework-free consent module for any JavaScript site. It notices every cookie or storage entry a page
tries to write, adds it to the site's list, classifies it, and applies the matching GDPR/ePrivacy rule.

## The rule that decides everything

Detection and listing are automatic. **Exemption never is.** A tracker nobody recognised is listed as
`unclassified` and refused, because placing it as "necessary" by guesswork would mean placing it without consent.

| Category | Consent | How an entry gets there |
|---|---|---|
| necessary | no | declared by the site, and nothing else |
| functional | yes, unless the site declares `exempt: true` | declared or signature |
| analytics | yes, unless the site declares `exempt: true` | declared or signature |
| marketing | always (`exempt` is ignored, with a warning) | declared or signature |
| unclassified | cannot be consented to: refused | nothing matched |

A well-known session, CSRF, load-balancer or payment-security name is not exempted either: a name proves nothing about how a site uses it. It
stays `unclassified`, with `necessary` as a suggestion. A heuristic may also *suggest* a category and purpose for an unclassified entry. The suggestion is shown to the developer (console,
callback, scanner) and never changes the treatment. Precedence: site declaration > signature > unclassified.

## Package

TypeScript, zero runtime dependency, ESM. Builds: `dist/index.js` (core + UI), per-adapter files, and
`dist/cookie-consent.iife.js` (`window.CookieConsent`) and `dist/cookie-consent.esm.js` in one file each for pages without a bundler. `.d.ts` for all. Importing any entry in Node (SSR) must not touch
`window`/`document`. Exports:

- main entry: `createCookieConsent(options)` (engine, banner and document events in one object), `createConsent(options)` (engine alone),
  `mountBanner(consent, uiOptions)`, `connectEvents(consent)`, `signatures`, types
- `/react`, `/vue`, `/svelte`, `/angular`, `/solid`, `/stimulus`: thin adapters, all peers optional. Each takes options or a consent. It stops only
  what it created. On a server and during hydration, everything but `necessary` is refused.
- `/server`: pure functions for Node/edge servers
- bin `js-cookie-consent-auto-managed`: the scanner

## Core API

```ts
type Kind = "cookie" | "local" | "session"
type Category = "necessary" | "functional" | "analytics" | "marketing" | "unclassified"
interface Declaration { name: string            // exact, or with `*` wildcards
  kind?: Kind | Kind[]                          // default "cookie"
  category: Exclude<Category,"unclassified">; vendor?: string; purpose?: string | Record<Lang,string>
  duration?: string | Record<Lang,string>; exempt?: boolean; hosts?: string[] }

const consent = createConsent({
  registry: Declaration[],
  storage: "local" | "cookie" | StorageAdapter,  // {get(): string|null, set(v), remove()}; default "local"
  storageKey: "cookie-consent", maxAgeDays: 182, revision: 1,
  endpoint: string | EndpointOptions,           // receives each choice
  mode: "enforce" | "observe",                  // observe: detects and reports, never blocks
  autoBlock: true,                              // known third-party hosts
  onDiscover(entry), onConsent(record), onChange(state),
  now?: () => number
})
consent.start()        // installs the guard, scans, returns consent; idempotent
consent.stop()         // restores every patched native
consent.state          // immutable snapshot {status:"undecided"|"decided", choices, entries, needsPrompt, open}
consent.subscribe(fn); consent.allows(category, vendor?)
consent.acceptAll(); consent.refuseAll(); consent.save({analytics:true})
consent.withdraw()     // = refuseAll + cleaning
consent.open(); consent.close()  // preferences panel
consent.whenAllowed(category, fn, vendor?)  // now or later, once; returns cancel
consent.declare(declarations)      // add at run time; may re-prompt
```

### Consent record
`{v:1, at, choices:{[category]:boolean}, covered:["analytics:Google",…], id?, notice?}`. `covered` lists the `category:vendor` pairs shown at the time of
the choice. `id` (random UUID) only when `onConsent` or `endpoint` is given, so a site can keep proof. Expired after `maxAgeDays`; the clock is not extended by visits.
Invalid or tampered JSON is treated as no choice. Storage that throws falls back to memory.

- No choice = refusal. Nothing requiring consent = no prompt at all.
- An entry is allowed when it is exempt, or its category is true **and** its pair is covered.
- `allows(category)` without a vendor is true when the category is accepted and no known pair of it is left to cover. `whenAllowed` follows the same rule.
- A pair not covered: if that category was accepted, or never asked, `needsPrompt` becomes true again (new purpose or vendor). If the category was refused,
  the refusal stands and the visitor is not asked again until expiry.
- Another tab changing the choice (`storage` event) is applied here.

`notice` is `{lang, hash}`, with the SHA-256 of the words of the interface and of the declared entries. Entries found in one browser are left out, so that a site
version has one text per language, which `notices(options)` lists. The hash is computed here because `crypto.subtle` is asynchronous and needs HTTPS.

### Endpoint
Each record is queued in local storage (`<storageKey>-outbox`, 20 at most), then sent as JSON with `keepalive`. Network errors, 408, 429 and 5xx keep it for
the next page or choice; other errors drop it with a console error. The visitor never waits for it. Two tabs may send the same record: `id` is the unique key.

### Detection (guard)
1. Patches: `Document.prototype.cookie` setter, `Storage.prototype.setItem` (tell local from session by identity),
   `cookieStore.set` when present. A write is identified, then passed or dropped. Deletions (max-age<=0, past expires) and `removeItem` always pass.
   Reads always work normally.
2. Existing entries: scan at start, on `cookieStore` `change`, on `visibilitychange`, and every 2 s only when `cookieStore` is absent. Catches cookies set by a server
   without HttpOnly, and property writes `localStorage.foo = 1`. A refused entry found this way is deleted.
   Exception: an unknown storage entry that this page did not write (there at start, saved while the page was hidden, or by another tab) is kept,
   because deleting a saved game is final and nobody said it was a tracker. `setItem` on it is refused.
3. Every new name is added to `entries` with category, vendor, source ("declared"|"signature"|"unknown"), kind, blocked, suggestion; `onDiscover` fires once per name. **Values are never kept, logged or reported.**
4. The module's own storage key is built into the registry as necessary.
Unknown names produce one `console.warn` naming the fix.

Cookie deletion tries no domain and each parent domain (`.a.b.c`, `.b.c`), and path `/` plus each parent path of the current page.

### Third-party resources
- Declarative, for markup: `<script type="text/plain" data-consent="analytics" data-consent-vendor="Google" data-src="…">`, inline too (recreated, keeps nonce); `<iframe|img data-consent="marketing" data-src>`. Activated once on consent, order kept; a MutationObserver finds later ones.
- `autoBlock`: patches the `src` setter and `setAttribute("src")` of script, iframe, img. A host in a signature or declaration (`hosts`) whose category is not allowed is held
  and restored on consent. Limit to document: resources written in the initial HTML have already been requested by the time the script runs.
- An image refused while outside the page is mostly a beacon: it is not sent on acceptance, only if the image is inserted. 100 of them are kept at most.

Withdrawal deletes entries of the refused categories and fires `onChange`. Code already running can't be unloaded: option `reloadOnWithdraw` (default false).

## UI (`mountBanner`)
Custom element-free: a host div with an open shadow root and `adoptedStyleSheets` (works under strict CSP; no inline style attribute, no innerHTML). Themed with templates,
CSS variables `--consent-*` and `::part()`. Texts in English, French, German, Spanish and Italian, language from `<html lang>`, every text can be overridden by `texts`.
- First layer: what and why in one sentence, optional privacy link, **Tout refuser** and **Tout accepter** with the same style, size and level, and "Choisir".
- Panel: one switch per category *that has entries*, off by default; necessary shown as always active; under each, a table of entries (name, vendor, purpose, duration). Unclassified ones listed as "blocked". Refuse all / accept all / save.
- A name that is not built in gives the look of `card`: a site makes its own template with `--consent-*` variables under `[data-consent-host][data-template="name"]`.
- A template only sets `--t-*` defaults and a little layout. The site's `--consent-*` variables always win, whatever the template. Refuse and accept share
  one class, so that no template or variable can make one stand out.
- WCAG 2.1 AA: region with label, panel is `<dialog>`-like with focus trap, Escape closes without choosing, focus returned, real checkboxes, 44px targets, contrast, reduced motion, no page blocking on layer one.
- Reopen: any element with `data-consent-open`, delegated click. A `floatingButton`, on by default because withdrawing must stay as easy as accepting.
- Not the site's own choice of pages: `mountBanner` returns `{destroy()}`; safe to call again (Turbo replaces the body: remounts if the host has left the document, via `turbo:load`-agnostic MutationObserver on documentElement childList).

## Events and Salesforce
`cookie-consent:change` and `cookie-consent:command` on `document` let isolated code follow and drive the consent. Their `detail` is JSON text, because
Lightning Web Security may turn an object that crosses a sandbox into `null`. A Lightning web component cannot see the cookies of the page, so the
engine runs as a page script and the components in `salesforce/` only exchange these events.

## Server (`/server`)
`parseConsent(cookieHeader, options)`, `filterSetCookie(setCookieHeaders, {registry, consent})` → `{allowed, blocked, unknown}`, and `consentMiddleware(options)` (Express/Connect style) which filters `Set-Cookie`, HttpOnly included, which no browser script can see. Needs `storage: "cookie"`.

## Scanner (`npx js-cookie-consent-auto-managed scan <url…> --registry consent.json [--write] [--json] [--accept]`)
Playwright (optional peer, clear message when missing). Opens each page in a clean context, collects all cookies (HttpOnly and third-party) plus local/session storage and compares with the registry.
`--write` adds recognised ones, with category; unknown ones go into a separate `toReview` list with the suggestion, never into `registry`. File: `{ "registry": Declaration[], "toReview": [] }`.
Exit 1 if there is an unlisted entry, for CI. Without `--accept`, an entry requiring consent found before any choice is reported as a violation (exit 1).

## Signatures
Roughly 40 vendors, only ones whose cookie names are publicly documented: Google Analytics/Ads, Meta, Matomo (`_pk_*`: analytics, not exempt by default), Hotjar, Clarity, TikTok, LinkedIn, Pinterest, X, Bing, Snapchat, HubSpot, Intercom, Crisp, Segment, Mixpanel, Amplitude, PostHog, Plausible (no cookie), YouTube, Vimeo, Stripe (`__stripe_mid/sid`, fraud: `necessary` suggested),
Cloudflare (`__cf_bm`, `cf_clearance`), frameworks' sessions and CSRF (PHPSESSID, JSESSIONID, connect.sid, laravel_session, XSRF-TOKEN, csrftoken, sessionid, `_*_session`, next-auth…). Each: patterns, hosts, category, vendor, purpose in the five languages. `_GRECAPTCHA` is `functional`, not `necessary`, on purpose: a site that needs it for security must assess that and declare it.

## Out of scope, to state in the README
IndexedDB, Cache API, fingerprinting, iframes' own cookies, IAB TCF, native apps. HttpOnly and third-party cookies are invisible to page scripts: scanner and server only. The module helps with compliance and does not certify it.

## Tests
Vitest + jsdom for the core and the adapters, every line and branch covered; Playwright (Chromium) end to end on small fixture servers, with a strict CSP and an HttpOnly cookie; axe-core on both layers of every template.
