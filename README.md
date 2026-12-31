# JS cookie consent auto-managed

**Open source cookie consent for any JavaScript site.** It detects the cookies and storage entries your pages
create, classifies them, blocks and deletes the ones the visitor has not accepted, and shows a customisable
banner designed around GDPR and CNIL rules. MIT licence, TypeScript, no runtime dependency, about 19 kB gzipped.

Works with **React, Next.js, Vue, Nuxt, Svelte, Angular, Solid, Stimulus, Rails, plain HTML** and, as Lightning
web components, **Salesforce Experience Cloud**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/templates-dark.webp">
  <img alt="Six cookie banner templates: card, bar, glass, center, paper and arcade" src="docs/images/templates.webp">
</picture>

- **Automatic**: notices every new cookie, `localStorage` and `sessionStorage` write, and names the vendor when it
  knows it.
- **Strict**: an unknown cookie is refused. It is never called "necessary" by guesswork: only your own declaration
  can do that.
- **Complete**: one component handles detection, blocking, deletion, banner, preferences, storage and proof.
- **Yours**: six animated templates, 41 CSS variables, five languages, every text replaceable.
- **Tested**: every line and branch is covered by tests, plus end-to-end tests in Chromium with a strict
  Content-Security-Policy and accessibility checks.

**Contents**:
[Install](#install) ·
[Quick start](#quick-start) ·
[Frameworks](#frameworks) ·
[Declare your cookies](#declare-your-cookies) ·
[Templates and theming](#templates-and-theming) ·
[Storage and endpoint](#storage-and-your-own-endpoint) ·
[Block third-party tags](#block-third-party-tags) ·
[Server](#filter-cookies-on-the-server) ·
[Scanner](#scan-your-site) ·
[API](#api) ·
[GDPR and CNIL](#gdpr-and-cnil-rules) ·
[Limits](#limits) ·
[FAQ](#faq) ·
[En français](#en-français)

> This module helps you comply. It does not certify that you do, and it is not legal advice: your declarations, your
> wording, your privacy policy and what your partners do remain your responsibility.

## Install

The package is not on the npm registry yet. Install it from GitHub; npm builds it for you:

```sh
npm install github:jeremygachet/js-cookie-consent-auto-managed#v1.2
```

**Without a bundler**, copy one of these files to your site from `node_modules/js-cookie-consent-auto-managed/dist/`:

| File | For |
| --- | --- |
| `cookie-consent.iife.js` | a classic script tag; it creates `window.CookieConsent` |
| `cookie-consent.esm.js` | `import` in the browser and import maps |

Serve it from your own domain: a consent tool should not call a third party.

## Quick start

### 1. Observe

```js
// consent.js
import { createCookieConsent } from "js-cookie-consent-auto-managed";

export const consent = createCookieConsent({
  mode: "observe", // blocks and deletes nothing yet
  registry: [
    { name: "shop_session", category: "necessary", purpose: "Keeps you signed in" },
    { name: "_ga*", category: "analytics", vendor: "Google Analytics", duration: "13 months" },
    {
      name: "VISITOR_INFO1_LIVE", category: "marketing", vendor: "YouTube", duration: "6 months",
      purpose: "Plays embedded videos", hosts: ["youtube.com"],
    },
  ],
  banner: { template: "card", privacyUrl: "/privacy" },
}).start();
```

**Only what is declared or seen can be accepted.** If a part of your page waits for consent, as the videos below do, declare
its vendor: nothing else can tell the module to ask about it.

Import this file **before any code that writes cookies**. Browse your site and read the console: each undeclared
name gives one warning.

### 2. Declare

Add what is yours to `registry`. The [scanner](#scan-your-site) can write most of the list for you.

### 3. Enforce

Remove `mode: "observe"`. From now on, anything undeclared or refused is blocked **and deleted, including cookies of
your own application that you forgot to declare**. This is why step 1 comes first.

One exception protects your visitors' data: an undeclared `localStorage` or `sessionStorage` entry that was already
there, such as a saved game, is kept. New writes to it are refused until you declare it. Known trackers are deleted.

### 4. Leave the door open

Visitors can reopen their choices with the floating button. If you prefer your own link, on every page:

```html
<button type="button" data-consent-open>Cookie preferences</button>
```

and set `banner: { floatingButton: false }`.

## Frameworks

Every adapter takes either options, or a consent you created yourself as above. The short examples leave out `registry`; yours needs it. **Creating it in your entry file is
the strictest setup**: nothing can write a cookie before it starts.

### Plain HTML

```html
<head>
  <script src="/js/cookie-consent.iife.js"></script>
  <script src="/js/consent.js"></script>
</head>
```

```js
// consent.js
CookieConsent.createCookieConsent({
  registry: [{ name: "_ga*", category: "analytics", vendor: "Google Analytics" }],
}).start();
```

### React

```jsx
// main.jsx
import { consent } from "./consent"; // first
import { createRoot } from "react-dom/client";
import { ConsentProvider } from "js-cookie-consent-auto-managed/react";
import { App } from "./App";

createRoot(document.getElementById("root")).render(
  <ConsentProvider options={consent}>
    <App />
  </ConsentProvider>,
);
```

```jsx
import { ConsentGate, useCookieConsent } from "js-cookie-consent-auto-managed/react";

export function Video() {
  const { consent, allows } = useCookieConsent();
  return (
    <>
      <p>Statistics are {allows("analytics") ? "on" : "off"}</p>
      <ConsentGate
        category="marketing"
        vendor="YouTube"
        fallback={<button onClick={() => consent.open()}>Allow videos</button>}
      >
        <iframe src="https://www.youtube.com/embed/VIDEO_ID" title="Video" />
      </ConsentGate>
    </>
  );
}
```

### Next.js

```tsx
// app/providers.tsx
"use client";
import type { ReactNode } from "react";
import { ConsentProvider } from "js-cookie-consent-auto-managed/react";

export function Providers({ children }: { children: ReactNode }) {
  return <ConsentProvider options={{ banner: { privacyUrl: "/privacy" } }}>{children}</ConsentProvider>;
}
```

Wrap the children of `app/layout.tsx` with it. Server rendering is safe: until the browser takes over, everything
but "necessary" is refused.

### Vue

```js
// main.js
import { consent } from "./consent"; // first
import { createApp } from "vue";
import { createConsentPlugin } from "js-cookie-consent-auto-managed/vue";
import App from "./App.vue";

createApp(App).use(createConsentPlugin(consent)).mount("#app");
```

```vue
<script setup>
import { useCookieConsent } from "js-cookie-consent-auto-managed/vue";
const { consent, allows } = useCookieConsent();
</script>

<template>
  <p v-if="allows('analytics')">Statistics are on</p>
  <ConsentGate category="marketing" vendor="YouTube">
    <iframe src="https://www.youtube.com/embed/VIDEO_ID" title="Video" />
    <template #fallback><button @click="consent.open()">Allow videos</button></template>
  </ConsentGate>
</template>
```

### Nuxt

```ts
// plugins/cookie-consent.ts
import { createConsentPlugin } from "js-cookie-consent-auto-managed/vue";

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.use(createConsentPlugin({ banner: { privacyUrl: "/privacy" } }));
});
```

### Svelte

```svelte
<script>
  import { onMount } from "svelte";
  import { createConsentStore } from "js-cookie-consent-auto-managed/svelte";

  const consent = createConsentStore({ banner: { privacyUrl: "/privacy" } });
  const analytics = consent.allows("analytics");
  onMount(consent.start);
</script>

{#if $analytics}<p>Statistics are on</p>{/if}
```

### Angular

```ts
// main.ts
import { bootstrapApplication } from "@angular/platform-browser";
import { provideCookieConsent } from "js-cookie-consent-auto-managed/angular";
import { AppComponent } from "./app.component";

bootstrapApplication(AppComponent, {
  providers: [provideCookieConsent({ banner: { privacyUrl: "/privacy" } })],
});
```

```ts
import { Component } from "@angular/core";
import { injectCookieConsent } from "js-cookie-consent-auto-managed/angular";

@Component({ selector: "app-video", template: `@if (allowed()) { <p>Videos are on</p> }` })
export class VideoComponent {
  readonly allowed = injectCookieConsent().allows("marketing", "YouTube");
}
```

### Solid

```jsx
import { Show } from "solid-js";
import { createConsentSignal } from "js-cookie-consent-auto-managed/solid";

export function Statistics() {
  const { allows } = createConsentSignal({ banner: { privacyUrl: "/privacy" } });
  return <Show when={allows("analytics")}>Statistics are on</Show>;
}
```

The adapter is written for Solid 2.

### Rails, Stimulus and Turbo

Copy `cookie-consent.esm.js` to `vendor/javascript/`, then:

```ruby
# config/importmap.rb
pin "cookie-consent", to: "cookie-consent.esm.js"
pin "consent" # app/javascript/consent.js
```

```js
// app/javascript/application.js
import "consent" // first: the file of the quick start, importing from "cookie-consent"
```

The banner survives the page changes of Turbo. With a bundler, `js-cookie-consent-auto-managed/stimulus` also offers
`createConsentController(Controller, consent)`, with the actions `open`, `acceptAll` and `refuseAll`.

### Salesforce (LWC)

[`salesforce/`](salesforce/README.md) holds a deployable project for Experience Cloud: the script as a static
resource, and three Lightning web components (preferences button, content gate, events service). **It is covered by
unit tests but has not been tried in a real Salesforce org yet**: follow its checklist in a sandbox first.

### Anything else

The script talks to other code through two events on `document`, with JSON text as `detail`:

```js
document.addEventListener("cookie-consent:change", (event) => {
  const { status, allowed } = JSON.parse(event.detail); // allowed: { functional, analytics, marketing }
});
document.dispatchEvent(new CustomEvent("cookie-consent:command", { detail: JSON.stringify({ action: "open" }) }));
```

Actions: `open`, `close`, `acceptAll`, `refuseAll`, `save` (with `choices`), and `state`, which asks for a
new `change` event.

## Declare your cookies

```js
{
  name: "_ga*",                    // exact, or with * wildcards
  kind: "cookie",                  // "cookie" (default), "local", "session", or an array
  category: "analytics",           // "necessary", "functional", "analytics" or "marketing"
  vendor: "Google Analytics",      // leave it out for your own cookies
  purpose: { en: "Audience measurement", fr: "Mesure d’audience" }, // or a string
  duration: "13 months",
  hosts: ["google-analytics.com"], // third-party hosts to hold until consent
  exempt: false                    // functional or analytics only, when the law exempts your use
}
```

| Category | Needs consent | Who can use it |
| --- | --- | --- |
| `necessary` | no | only you, in `registry` |
| `functional`, `analytics` | yes, unless you declare `exempt: true` | you, or a known vendor |
| `marketing` | always | you, or a known vendor |
| `unclassified` | refused, whatever the visitor answers | anything nobody has identified |

**What happens to a new cookie?**

1. It is seen, either while it is written (`document.cookie`, `cookieStore.set`, `setItem`) or by a scan of what exists.
2. It is classified: your declaration, else a built-in vendor signature, else `unclassified`.
3. It is listed in the preferences panel, and `onDiscover` is called once. Values are never kept, logged or sent.
4. It is allowed, or blocked and deleted. An unknown storage entry that was there before the page is kept, but frozen.
5. If it comes from a new vendor in a category the visitor accepted or never saw, the banner comes back.

A known session, security or load-balancing cookie gets a console hint suggesting `necessary`. It stays refused until
you declare it.

## Templates and theming

| `template` | Look | Entrance |
| --- | --- | --- |
| `card` (default) | sober card in a corner, with soft depth | rises |
| `bar` | dark strip across the bottom, in three columns on a large screen | slides up |
| `glass` | translucent pane that takes the colours of the page | comes into focus |
| `center` | in the middle of the screen, under a bitten cookie | pops |
| `paper` | page of a squared school notebook, for stories and children's sites | drops and settles |
| `arcade` | pixel corners and a title bar, for games | steps in |

All of them support dark mode (tell the browser that your site does, with `:root { color-scheme: light dark; }`), phones and `prefers-reduced-motion`. "Reject all" and "Accept all" always share the
same style, size and level: no template and no variable can make one stand out.

### Variables

Every template reads the same 41 variables. They are standard CSS custom properties: no build step and no preprocessor
is needed, and they can change while the page runs. Set any of them on `:root`:

```css
:root {
  --consent-accent: #0b5d4b;
  --consent-accent-text: #ffffff;
  --consent-radius: 20px;
  --consent-font: "Inter", sans-serif;
}
```

The defaults below are those of `card`. The other templates have their own.

**Colours**

| Variable | Controls | Default |
| --- | --- | --- |
| `--consent-surface` | background colour | white, dark grey in dark mode |
| `--consent-text` | text colour | near black, near white in dark mode |
| `--consent-muted` | secondary text of the panel | the text, softened |
| `--consent-accent` | buttons and switches | dark blue, light blue in dark mode |
| `--consent-accent-text` | text on the buttons | white, dark blue in dark mode |
| `--consent-border` | borders and separators | light grey, dark grey in dark mode |
| `--consent-focus` | ring around the focused element | the text colour |
| `--consent-backdrop` | veil behind the panel | translucent black |
| `--consent-background-image` | gradient or image over the background colour | `none` |
| `--consent-opacity` | opacity of the banner background | `100%` |
| `--consent-blur` | blur behind a transparent banner | `0px` |
| `--consent-saturate` | saturation behind a transparent banner | `1` |
| `--consent-shadow` | shadow of the banner and the panel | two soft layers |

**Text**

| Variable | Controls | Default |
| --- | --- | --- |
| `--consent-font` | font family | `system-ui, sans-serif` |
| `--consent-font-size` | base text size: the other sizes follow | `15px` |
| `--consent-line-height` | line height | `1.5` |
| `--consent-title-font` | font family of the titles | same as the text |
| `--consent-title-size` | size of the main title | `1.3em` |
| `--consent-title-weight` | weight of the titles | `700` |
| `--consent-align` | alignment of the title and the message | `start` |

**Shape and size**

| Variable | Controls | Default |
| --- | --- | --- |
| `--consent-radius` | corners of the banner and the panel | `18px` |
| `--consent-panel-radius` | corners of the panel alone | same as the banner |
| `--consent-border-width` | width of the outer border | `1px` |
| `--consent-space` | inner spacing | `20px` |
| `--consent-width` | width of the banner | `440px` |
| `--consent-panel-width` | widest size of the panel | `720px` |

**Buttons**

| Variable | Controls | Default |
| --- | --- | --- |
| `--consent-button-radius` | corners | `10px` |
| `--consent-button-border-width` | border width | `2px` |
| `--consent-button-height` | smallest height, never under `44px` | `44px` |
| `--consent-button-weight` | font weight | `600` |
| `--consent-button-transform` | `uppercase`, for example | `none` |
| `--consent-button-shadow` | shadow of "Reject all" and "Accept all" | `none` |

**Position**

| Variable | Controls | Default |
| --- | --- | --- |
| `--consent-offset` | distance to the edges of the screen | `16px` |
| `--consent-inset` | place of the banner: top, right, bottom, left | bottom left corner |
| `--consent-margin` | outer margin: `auto` centres between two edges | `0` |
| `--consent-floating-inset` | place of the permanent button | bottom left corner |
| `--consent-z` | stacking order | `2147483000` |

**Animation**

| Variable | Controls | Default |
| --- | --- | --- |
| `--consent-enter` | entrance of the banner | `consent-rise` |
| `--consent-enter-panel` | entrance of the panel | `consent-zoom` |
| `--consent-duration` | length | `.4s` |
| `--consent-easing` | rhythm | `cubic-bezier(.2, .9, .3, 1)` |

The entrances are `consent-rise`, `consent-zoom`, `consent-fade`, `consent-slide`, `consent-focus`, `consent-pop`,
`consent-drop`, `consent-insert` and `none`.

Go in pairs: `--consent-accent` with `--consent-accent-text`, `--consent-surface` with `--consent-text`. Check the
contrast after changing colours. For a value that differs in dark mode, use `light-dark(#ffffff, #17181c)`.

### Create your own template

A template is a name and some variables. Give the name to the banner, then write its variables under that name. What you
leave out keeps the look of `card`:

```js
createCookieConsent({ banner: { template: "ocean" } }).start();
```

```css
[data-consent-host][data-template="ocean"] {
  --consent-surface: light-dark(#f2fafc, #06222d);
  --consent-text: light-dark(#06222d, #e6f6fa);
  --consent-accent: light-dark(#00506e, #7fd6ee);
  --consent-accent-text: light-dark(#ffffff, #06222d);
  --consent-border: light-dark(#9ccbd8, #1f5566);
  --consent-radius: 24px;
  --consent-button-radius: 999px;
  --consent-width: 520px;
  --consent-inset: auto 0 24px;   /* bottom… */
  --consent-margin: 0 auto;       /* …and centred */
  --consent-enter: consent-pop;
}
```

To start from another built-in template, keep its name and use `[data-template="paper"]` as the selector. These
variables win over those of `:root`.

### With Sass, Less, PostCSS or Tailwind

The module has no preprocessor of its own. Yours only has to write the variables above. The one trap: Sass and Less copy
the value of a custom property as it is, so a variable of theirs has to be interpolated.

```scss
// Sass
$brand: #0b5d4b;

:root {
  --consent-accent: #{$brand}; // not $brand, which would be copied as text
}
```

```less
// Less
@brand: #0b5d4b;

:root {
  --consent-accent: @{brand};
}
```

With Sass, one map can hold all your templates:

```scss
@use "sass:meta";

$templates: (
  "ocean": (
    "accent": #00506e,
    "accent-text": #ffffff,
    "radius": 24px,
    "font": ("Inter", sans-serif),
  ),
  "forest": (
    "accent": #0b5d4b,
    "accent-text": #ffffff,
    "radius": 8px,
  ),
);

@each $name, $variables in $templates {
  [data-consent-host][data-template="#{$name}"] {
    @each $variable, $value in $variables {
      --consent-#{$variable}: #{meta.inspect($value)}; // `inspect` keeps the quotes of font names
    }
  }
}
```

With PostCSS, Tailwind or any design system that already has CSS variables, refer to them:

```css
:root {
  --consent-accent: var(--color-brand-600);
  --consent-font: var(--font-sans);
}
```

These rules belong in the global style sheet of the site, not in a CSS module or a scoped `<style>` of a component.

### Beyond the variables

Style the parts (`banner`, `title`, `message`, `purposes`, `panel`, `backdrop`, `category`, `switch`,
`privacy-link`, `button`, `accept`, `refuse`, `customize`, `save`, `close`, `floating-button`) or pass your own rules
with `banner: { css: "…" }`, where you can also declare the `@keyframes` of an entrance of your own:

```css
[data-consent-host]::part(title) { text-transform: uppercase; }
```

Whatever you change, keep refusing as visible as accepting.

### Languages and interface

**Languages**: English, French, German, Spanish and Italian, chosen from the `lang` attribute of the page. Force one with
`banner: { lang: "fr" }`, and replace any text with `banner: { texts: { message: "…" } }`.

**Your own interface**: pass `banner: false` and call the [API](#api).

Try everything live: clone the repository, run `npm install`, serve the folder with `npx serve .` and open `/examples/`.

## Storage and your own endpoint

The choice is kept in `localStorage`, under `cookie-consent`:

```json
{
  "v": 1,
  "at": 1798566400000,
  "choices": { "analytics": true, "marketing": false },
  "covered": ["analytics:Google Analytics", "marketing:YouTube"],
  "id": "3f0c9c1e-6c0b-4a53-9a55-0a4f5a0b1a5e",
  "notice": { "lang": "en", "hash": "9b1f…" }
}
```

`covered` lists what the visitor was asked about. `id` identifies the decision, not the person. `notice` names the
language and the text that were shown. Both only exist when you use `endpoint` or `onConsent`.

To keep the proof of consent on your side, give an endpoint. Each choice is sent there as JSON:

```js
createCookieConsent({
  endpoint: "/api/consents",
  // or, in detail:
  endpoint: {
    url: "/api/consents",
    method: "POST",
    headers: { "X-CSRF-Token": token },
    credentials: "same-origin",
    transform: (record) => ({ ...record, site: "shop" }),
  },
});
```

If your server is unreachable, busy (408, 429) or broken (5xx), the record waits in the browser and is sent again with
the next page or choice. Other errors are reported on the console and not retried. A failure never blocks the visitor.
The same record may arrive twice: use `id` as a unique key.

**Keep the text too.** A record holds the SHA-256 of the text, not the text. List the texts each time you publish your
site, and store them by `hash`: a record then leads to the exact words the visitor could read.

```js
import { notices } from "js-cookie-consent-auto-managed";

for (const { lang, hash, text } of notices(options)) save(hash, lang, text); // same options as createCookieConsent
```

The text holds the words of the interface and the entries of your `registry`. The vendors found by the module itself are
in `covered`. If you call `declare()` later, add the same declarations to the `registry` you give to `notices()`. With an
interface of your own, call `consent.setNotice(() => ({ lang, text }))`.

Need the choice in server requests? Set `storage: "cookie"`. Need something else? Pass an object with synchronous `get`,
`set` and `remove`.

## Block third-party tags

Scripts, iframes and images that JavaScript adds from a known third party are held until consent (`autoBlock`, on by
default). Tags **written in your HTML** are requested before any script can act, so mark them:

```html
<script type="text/plain" data-consent="analytics" data-consent-vendor="Google Analytics"
        data-src="https://www.googletagmanager.com/gtag/js?id=G-XXXX"></script>

<iframe data-consent="marketing" data-consent-vendor="YouTube"
        data-src="https://www.youtube.com/embed/VIDEO_ID" title="Video"></iframe>
```

Inline scripts work too and keep their `nonce`. They run in order, once.

**Google Consent Mode**: forward the choice from `onChange`.

```js
window.dataLayer = window.dataLayer || [];
function gtag() { dataLayer.push(arguments); }

const signals = ({ analytics, marketing }) => {
  const value = (granted) => (granted ? "granted" : "denied");
  return {
    analytics_storage: value(analytics),
    ad_storage: value(marketing),
    ad_user_data: value(marketing),
    ad_personalization: value(marketing),
  };
};

gtag("consent", "default", signals({}));
createCookieConsent({ onChange: ({ choices }) => gtag("consent", "update", signals(choices)) }).start();
```

## Filter cookies on the server

No script can see `HttpOnly` cookies. On an Express or Connect server, the middleware removes from your responses the cookies
the visitor has not accepted, and expires the ones the browser still sends back (those set on the path `/`). It needs `storage: "cookie"` in the browser.

```js
import express from "express";
import { consentMiddleware } from "js-cookie-consent-auto-managed/server";

const app = express();
app.use(consentMiddleware({ registry })); // before anything that sets cookies
```

`parseConsent(cookieHeader)` and `filterSetCookie(headers, { registry, consent })` do the same for any other JavaScript
server or edge function.

## Scan your site

The scanner opens your pages in Chromium and lists every cookie, `HttpOnly` and third-party ones included:

```sh
npm install -D playwright && npx playwright install chromium
npx js-cookie-consent-auto-managed scan https://example.com https://example.com/shop --registry consent.json --write
```

| Option | Effect |
| --- | --- |
| `--registry <file>` | JSON file: `{ "registry": [], "toReview": [] }` |
| `--write` | adds known vendors to `registry` and unknown names to `toReview`, never the other way round |
| `--accept` | presses "Accept all" first, to see what loads after consent |
| `--json` | machine-readable report |
| `--key <name>` | your `storageKey`, if you changed it |

It exits with `1` when something is undeclared or was set before consent, so it can guard your CI. Scan a page in
`observe` mode to build the list: in `enforce` mode, unknown cookies are already gone.

It exits with `2` when a page answers with an HTTP error. With `--accept`, a page without a visible "Accept all" button is
checked as if nothing had been accepted.

## API

```js
consent.start();                       // start detecting and blocking
consent.stop();                        // stop, and restore the browser functions
consent.state;                         // { status, choices, entries, needsPrompt, open }
consent.subscribe((state) => {});      // now and on every change; returns unsubscribe
consent.allows("analytics", "Matomo"); // without a vendor: every known vendor of the category
consent.whenAllowed("analytics", fn, "Matomo"); // once, now or later; returns cancel
consent.acceptAll();
consent.refuseAll();                   // also named withdraw()
consent.save({ analytics: true });
consent.open();                        // the preferences panel
consent.close();
consent.declare([{ name: "map", category: "functional" }]);
consent.setNotice(() => ({ lang: "en", text })); // only for an interface of your own
```

**Name the vendor when you load its script.** A visitor who accepted advertising from A has not accepted B, which you
add a month later. The vendor must be in `registry`, or the visitor is never asked and `fn` never runs.

```js
consent.whenAllowed("marketing", loadB, "B"); // waits for B, and only for B
consent.whenAllowed("marketing", loadAll);    // waits until no vendor of the category is left to accept
```

| Option | Default | Role |
| --- | --- | --- |
| `registry` | `[]` | your declarations |
| `mode` | `"enforce"` | `"observe"` reports without blocking |
| `banner` | `{}` | `template`, `lang`, `texts`, `privacyUrl`, `floatingButton`, `place`, `css`, or `false` |
| `storage` | `"local"` | `"local"`, `"cookie"` or your own |
| `storageKey` | `"cookie-consent"` | name of the stored choice |
| `endpoint` | none | where to send choices |
| `maxAgeDays` | `182` | days before asking again |
| `revision` | `1` | increase it to ask everyone again |
| `autoBlock` | `true` | hold known third-party resources |
| `reloadOnWithdraw` | `false` | reload the page when consent is withdrawn |
| `onDiscover(entry)` | none | a new name was seen |
| `onConsent(record)` | none | the visitor chose |
| `onChange(state)` | none | anything changed |

Everything is typed, and each option and method is documented in the types.

## GDPR and CNIL rules

| Rule | What the module does |
| --- | --- |
| No tracker before consent | blocks writes and third-party tags until the visitor accepts |
| Refusing is as easy as accepting | same button, same level, one click |
| Silence is a refusal | nothing is placed while the banner is unanswered; switches are off by default |
| Consent is informed | purposes on the first screen; name, provider, purpose and duration in the panel |
| Consent is specific | one choice per category; a new vendor asks again |
| Withdrawing is as easy as giving | permanent button; refused cookies are deleted |
| The choice is remembered | about six months for a refusal as for an acceptance, never extended by visits |
| Consent can be proved | dated record with what was shown, sent to your endpoint |
| Exemptions are limited | only you can declare one, never a guess |

Sources: the CNIL's
[consolidated recommendation on cookies](https://cnil.fr/sites/default/files/2026-01/recommandation_cookies_consolidee.pdf)
and [questions and answers](https://cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/FAQ) (both in French).

## Limits

- **`HttpOnly` cookies and cookies of other domains** are invisible to page scripts. Use the middleware and the scanner.
- Code that has already run cannot be unloaded: `reloadOnWithdraw: true` reloads the page.
- `autoBlock` does not cover your initial HTML, elements created with `innerHTML`, `srcset`, CSS, `fetch` or
  `sendBeacon`. Use `data-consent` markup, or load the tag from `whenAllowed` with its vendor, declared in `registry`.
- `localStorage.name = value` is not intercepted: the entry is removed by the next scan. If its name is unknown and the
  entry was there before the page, it stays: declare it, as the console asks.
- On plain HTTP without the Cookie Store API, cookies are checked every two seconds in addition to each write.
- A cookie set on a path that is not a parent of the current page, or a partitioned one, may resist deletion.
- Not covered: IndexedDB, Cache API, fingerprinting, cookies set inside iframes, IAB TCF, native apps.
- The choice is kept per origin: each subdomain asks.
- `data-consent` markup becomes a script once accepted, so keep escaping user content as you must anyway.
- Automated tests run in Chromium, Firefox and WebKit, the engine of Safari. Safari itself, on a Mac or an iPhone, and
  screen readers have not been tested yet.

## FAQ

### What is JS cookie consent auto-managed?

A free, open source JavaScript module that manages cookie consent on a website. It finds the cookies the site really
uses, asks the visitor, and enforces the answer by blocking and deleting cookies, not only by showing a banner.

### How is it different from a simple cookie banner?

A simple banner records an answer and leaves you to act on it. This module sits in front of `document.cookie`, the Cookie
Store API and web storage, so a refused or unknown cookie is not written at all.

### Does it delete cookies that were not accepted?

Yes, at start, when consent is withdrawn and while the page is open. `HttpOnly` cookies need the server middleware. Only
unknown `localStorage` and `sessionStorage` entries that were already there are kept, so that no data is lost.

### What happens to a cookie it does not know?

It is blocked, listed as unclassified and reported to the developer. "Accept all" does not allow it either, because the
visitor could not be told what it does.

### Does it work with Google Analytics, Matomo, Meta Pixel or YouTube?

Yes. They are among about 40 vendors and platforms recognised by name and host. Any other can be declared in one line.

### Can Matomo or another audience tool run without consent?

Only if your setup meets the conditions of the exemption, which you must check with the CNIL or your authority. In that case,
declare it with `exempt: true`.

### Does it need a server or an account?

No. Everything runs on your site. The endpoint is optional and is yours.

### Does it work with a strict Content-Security-Policy?

Yes: no inline style, no `eval`, no HTML injection. The banner lives in a shadow root, so your CSS and its CSS do not mix.

### Does it slow the site down?

It adds about 19 kB gzipped, with no network request of its own.

## En français

**JS cookie consent auto-managed** est un module JavaScript open source (licence MIT) de gestion du consentement aux
cookies, pour tout site : React, Vue, Svelte, Angular, Solid, Rails, HTML simple ou Salesforce. Il détecte les nouveaux
cookies, les classe, bloque et supprime ceux qui ne sont pas acceptés, et affiche un bandeau personnalisable pensé pour les
règles du RGPD et de la CNIL : refuser est aussi simple qu'accepter, le choix est gardé six mois et reste modifiable.

**Un cookie inconnu n'est jamais classé « nécessaire »** : il est refusé tant que vous ne l'avez pas déclaré. Les choix
sont enregistrés dans le `localStorage` et, si vous le souhaitez, envoyés à votre propre endpoint.

```js
import { createCookieConsent } from "js-cookie-consent-auto-managed";

createCookieConsent({
  mode: "observe", // à retirer une fois vos propres cookies déclarés
  registry: [{ name: "_ga*", category: "analytics", vendor: "Google Analytics" }],
  banner: { template: "paper", privacyUrl: "/confidentialite" },
}).start();
```

Commencez par `observe` : dans le mode normal, tout ce qui n'est pas déclaré est supprimé, y compris vos propres cookies.
Le module aide à la mise en conformité ; il ne la certifie pas.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [design notes](docs/design.md). Changes are listed in the
[changelog](CHANGELOG.md).

## License

[MIT](LICENSE)
