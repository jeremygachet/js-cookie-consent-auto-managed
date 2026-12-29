# Consentinel

Cookie consent for any JavaScript site, without a framework and without runtime dependencies. It notices
the cookies and storage entries a page tries to write, adds them to the site's list, classifies them and
applies the matching GDPR/ePrivacy rule.

**Detection and listing are automatic. Exemption never is.** A name nobody recognises is listed as
`unclassified` and refused: calling it "necessary" by guesswork would mean placing it without consent.

Consentinel helps you comply. It does not certify that you do: the registry, the wording, your privacy
policy and what your servers and partners do remain your responsibility.

[Résumé en français](#en-français)

## Quick start

```sh
npm install consentinel
```

```js
import { createConsent, mountBanner } from "js-cookie-consent-auto-managed";

export const consent = createConsent({
  registry: [
    { name: "shop_session", category: "necessary", purpose: "Keeps you signed in" },
    { name: "_ga_*", category: "analytics", vendor: "Google Analytics", duration: "13 months" },
  ],
  mode: "observe", // start here, see below
}).start();

mountBanner(consent, { privacyUrl: "/privacy", floatingButton: true });
```

Load it **before any code that writes cookies**. In a bundle, put this in its own module and import that
module first: a write made before `start()` is not intercepted (it is found and cleaned by the scan).

### Start in observe mode

In the default `enforce` mode, everything refused that already exists is **deleted**, including cookies and
storage entries of your own application that you have not declared. Run with `mode: "observe"` first, read
the console warnings (or use `onDiscover`, or the scanner), declare what is yours, then remove the option.

Any element with `data-consent-open` reopens the preferences:

```html
<button type="button" data-consent-open>Cookie preferences</button>
```

Block your own tags until consent:

```html
<script type="text/plain" data-consent="analytics" data-consent-vendor="Google Analytics"
        data-src="https://www.googletagmanager.com/gtag/js?id=G-XXXX"></script>
<iframe data-consent="marketing" data-consent-vendor="YouTube" data-src="https://www.youtube.com/embed/…"></iframe>
```

Inline scripts work too and keep their `nonce`. Scripts run one at a time, in document order. With
`autoBlock` (on by default), scripts, iframes and images that JavaScript points at a host known from a
signature or a declaration's `hosts` are held until consent.

## Platforms

### Plain HTML

```html
<head>
  <script src="/vendor/cookie-consent.iife.js"></script>
  <script src="/consent.js"></script> <!-- const consent = CookieConsent.createConsent({…}).start(); -->
</head>
```

In `consent.js`, call `CookieConsent.mountBanner(consent)` once the DOM is ready. See [`examples/`](examples/).

### React

```jsx
import { useConsent, ConsentGate } from "js-cookie-consent-auto-managed/react";
import { consent } from "./consent";

export function Map() {
  const { status } = useConsent(consent);
  return (
    <ConsentGate consent={consent} category="functional" fallback={<button onClick={() => consent.open()}>Enable the map</button>}>
      <TheMap />
    </ConsentGate>
  );
}
```

`ConsentGate` only reads the choice: declare what the gated component writes in the registry, or the
visitor is never asked about it.

### Vue

```vue
<script setup>
import { useConsent } from "js-cookie-consent-auto-managed/vue";
import { consent } from "./consent";
const state = useConsent(consent);
</script>

<template>
  <button @click="consent.open()">Cookies ({{ state.status }})</button>
</template>
```

### Svelte

`consent` follows the store contract, so no adapter is needed:

```svelte
<script>
  import { consent } from "./consent";
</script>

<button onclick={() => consent.open()}>Cookies ({$consent.status})</button>
```

### Angular

```ts
import { Injectable, signal } from "@angular/core";
import { consent } from "./consent";

@Injectable({ providedIn: "root" })
export class ConsentService {
  readonly state = signal(consent.state);
  constructor() {
    consent.subscribe((s) => this.state.set(s));
  }
  open() { consent.open(); }
}
```

Import `./consent` first in `main.ts`.

### Stimulus / Rails

```js
import "./consent"; // first
import { Application, Controller } from "@hotwired/stimulus";
import { createConsentController } from "js-cookie-consent-auto-managed/stimulus";
import { consent } from "./consent";

Application.start().register("consent", createConsentController(Controller, consent));
```

```erb
<a href="#" data-controller="consent" data-action="consent#open">Cookies</a>
```

The banner puts itself back when Turbo replaces `<body>`. Declare your session cookie (`_myapp_session` is
already recognised).

### Express

```js
import express from "express";
import { consentMiddleware } from "js-cookie-consent-auto-managed/server";
import registry from "./consent.json" with { type: "json" };

const app = express();
app.use(consentMiddleware({ registry: registry.registry })); // before anything that sets cookies
```

It filters outgoing `Set-Cookie` headers, HttpOnly ones included, according to the visitor's choice. It
needs `storage: "cookie"` (the default) in the browser, and every cookie your server depends on must be
declared. `parseConsent(cookieHeader)` and `filterSetCookie(headers, { registry, consent })` are pure
functions for other servers and edge runtimes.

## Registry

```ts
{
  name: "_ga_*",                 // exact, or with * wildcards
  kind: "cookie",                // "cookie" (default), "local", "session", or an array
  category: "analytics",         // "necessary" | "functional" | "analytics" | "marketing"
  vendor: "Google Analytics",
  purpose: { fr: "Mesure d’audience", en: "Audience measurement" }, // or a string
  duration: "13 months",
  exempt: false,                 // functional/analytics only, when the law exempts your setup
  hosts: ["google-analytics.com"] // matched by domain suffix, for autoBlock
}
```

| Category | Consent needed |
|---|---|
| necessary | no |
| functional, analytics | yes, unless you declare `exempt: true` |
| marketing | always (`exempt` is ignored) |
| unclassified | cannot be consented to: refused |

Your declaration wins over the built-in signatures (`import { signatures } from "js-cookie-consent-auto-managed"`), which win
over "unclassified". `consent.declare([...])` adds entries at run time.

## How a new cookie is handled

1. It is seen: on write (`document.cookie`, `cookieStore.set`, `setItem`) or by a scan (at start, on cookie
   changes, when the tab becomes visible, and every 2 s in browsers without `cookieStore`).
2. It is classified: declaration, else signature, else `unclassified`.
3. It is listed in `consent.state.entries`, `onDiscover` fires once, and an unknown name logs one warning.
   Only names are handled: **values are never kept, logged or reported**.
4. It is treated: written if allowed, otherwise dropped (and deleted if it already exists).
5. If it belongs to a new vendor in a category the visitor accepted or was never asked about, the banner
   comes back. A refused category stays refused until the choice expires.

For an unknown name, `entry.suggestion` may propose a category. It never changes the treatment.

## API

```js
consent.start(); consent.stop();           // stop() restores the native functions
consent.state;                             // { status, choices, entries, needsPrompt, open }
consent.subscribe(fn);                     // calls fn now and on changes; returns unsubscribe
consent.allows("analytics", "Matomo");
consent.acceptAll(); consent.refuseAll(); consent.save({ analytics: true }); consent.withdraw();
consent.open(); consent.close();
consent.whenAllowed("analytics", () => loadChart()); // once; returns cancel
```

Options: `registry`, `storage` (`"cookie"` default, `"local"`, or `{ get, set, remove }`), `storageKey`
(`"js-cookie-consent-auto-managed"`), `maxAgeDays` (182, not extended by visits), `mode`, `autoBlock`, `reloadOnWithdraw`,
`onDiscover`, `onConsent`, `onChange`, `now`.

The stored record is `{ v: 1, at, choices, covered, id? }`. `covered` lists the `category:vendor` pairs shown
when the visitor chose. `id` is a random UUID, added only when you pass `onConsent`, so that you can keep
proof of consent on your side.

## Scanner

Page scripts cannot see HttpOnly or third-party cookies. The scanner can:

```sh
npm install -D playwright && npx playwright install chromium
npx consentinel scan https://example.com https://example.com/shop --registry consent.json
```

The file is `{ "registry": [...], "toReview": [] }`. `--write` adds recognised entries to `registry` and puts
unknown ones in `toReview` with a suggestion; it never moves a guess into `registry`. `--accept` presses
"Accept all" first; without it, anything needing consent is reported as a violation. `--json` gives a
machine-readable report. Exit code: `0` clean, `1` unlisted entry or violation, `2` could not scan.

```yaml
- run: npx playwright install --with-deps chromium
- run: npx consentinel scan http://localhost:3000 --registry consent.json
```

To build the list, scan a build running in `observe` mode: in `enforce` mode the module has already dropped
the unknown writes, so the scanner cannot see them.

## Theming

The banner lives in a shadow root styled with a constructable stylesheet: no `<style>`, no `style`
attribute, no `innerHTML`, no `eval`, so it works under a strict Content-Security-Policy.

```css
[data-consent-host] {
  --consent-accent: #0b5d4b;
  --consent-accent-fg: #fff;
  --consent-bg: #fff;
  --consent-fg: #111;
  --consent-border: #767676;
  --consent-radius: 4px;
  --consent-font: Inter, sans-serif;
  --consent-z: 9999;
}
[data-consent-host]::part(button) { text-transform: uppercase; }
```

Parts: `banner`, `panel`, `backdrop`, `category`, `switch`, `privacy-link`, `button`, `accept`, `refuse`,
`customize`, `save`, `close`, `floating-button`. Keep "Accept all" and "Reject all" equally visible, and
check contrast after changing colours.

Texts are French or English after `<html lang>`, and each can be replaced:
`mountBanner(consent, { lang: "fr", texts: { message: "…" } })`.

## Limits

- Not covered: IndexedDB, Cache API, fingerprinting, cookies set inside iframes, IAB TCF, native apps.
- HttpOnly and third-party cookies are invisible to page scripts: only the scanner and the server helpers
  see them.
- `autoBlock` cannot stop what is written in the initial HTML: it has been requested before any script runs.
  Use the `data-consent` markup there. It also does not cover elements created through `innerHTML`,
  `srcset`, CSS, `fetch` or `sendBeacon`.
- Code already running cannot be unloaded. `reloadOnWithdraw: true` reloads the page on withdrawal.
- `localStorage.name = value` is not intercepted; the entry is removed at the next scan.
- A cookie set on a path that is not a parent of the current page, or a partitioned cookie, may not be
  deletable from the page.
- The choice is kept per host: subdomains each ask.
- Signatures match by name. In particular any `_*_session` cookie is taken for a Rails session, hence
  necessary. Declare the name yourself if it is something else.
- `data-consent` markup is something your own code turns into scripts. With `'strict-dynamic'` in your CSP,
  an HTML injection could use it to load a script: escape user content as you must anyway.

## En français

Consentinel est un module de consentement aux cookies pour tout site JavaScript. Il détecte les cookies et
entrées de stockage qu'une page tente d'écrire, les ajoute à la liste du site, les classe et applique la
règle RGPD / ePrivacy correspondante. **La détection est automatique, l'exemption ne l'est jamais** : un nom
inconnu est listé comme « non classé » et refusé.

```js
import { createConsent, mountBanner } from "js-cookie-consent-auto-managed";

const consent = createConsent({
  registry: [{ name: "_ga_*", category: "analytics", vendor: "Google Analytics" }],
  mode: "observe", // à retirer une fois vos propres cookies déclarés
}).start();
mountBanner(consent);
```

En mode `enforce` (par défaut), ce qui est refusé est supprimé, y compris vos propres entrées non déclarées :
commencez par `observe`. Les boutons « Tout refuser » et « Tout accepter » ont la même présentation. Le
module aide à la mise en conformité ; il ne la certifie pas.

## Development

```sh
npm ci
npm run typecheck && npm test
npm run build && npm run smoke && npm run test:e2e
```

### Picking up the work

`docs/design.md` holds the decisions and their reasons; read it before changing how an entry is treated. The rule
that must survive any change: an unknown name is never exempted automatically.

Open points: try Firefox, Safari and a screen reader; publish to npm (the name `consentinel` was free on 2026-12-29);
compile the Svelte, Angular and Rails recipes. Vendor names were compared with the
[Open Cookie Database](https://github.com/jkwakman/Open-Cookie-Database) on 2026-12-29, not with each vendor's documentation.
`_GRECAPTCHA` is `functional`, not `necessary`, on purpose: a site that needs it for security must assess that and declare it.

## License

[MIT](LICENSE)
