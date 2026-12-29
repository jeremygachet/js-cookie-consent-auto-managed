# Cookie consent for Salesforce Experience Cloud (LWC)

Lightning web components and static resources that bring this cookie consent module to Experience Cloud
sites, LWR and Aura.

> **Not tested in a Salesforce org.** The components are covered by Jest tests with `@salesforce/sfdx-lwc-jest`,
> which does not reproduce Lightning Web Security, Experience Builder or the site's Content Security Policy.
> Try everything in a sandbox first, starting with the [checklist](#check-in-your-sandbox).

## How it works

Lightning Web Security (LWS) runs each namespace in its own sandbox, where `document.cookie`, `localStorage`
and `sessionStorage` are partitioned. A Lightning web component therefore cannot see or delete the cookies of
the page. So:

- the **script** runs in the page itself, loaded from the head markup. It shows the banner and applies consent;
- the **components** only exchange events with it on `document`: `cookie-consent:change` and
  `cookie-consent:command`.

| Item | Role |
| --- | --- |
| `cookieConsent` (static resource) | The library |
| `cookieConsentConfig` (static resource) | Your options; it starts the library |
| `cookieConsentButton` | "Manage cookies" button |
| `cookieConsentGate` | Shows content only while a category is allowed |
| `cookieConsentEvents` | Service module for your own components |

**Internal Lightning Experience is not supported:** it has no head markup, so consent cannot be enforced there.

## Install

You need [Salesforce CLI](https://developer.salesforce.com/docs/platform/salesforce-cli-reference/guide/cli_reference_project_deploy_start.html)
and an Experience Cloud site.

### 1. Get the library

Build it from the root of the repository:

```sh
npm install
npm run build
node scripts/salesforce.mjs
```

Or, without building, take `cookie-consent.iife.js` from the `dist` folder of the published npm package
`js-cookie-consent-auto-managed` and save it as
`salesforce/force-app/main/default/staticresources/cookieConsent.js`.

### 2. Set your options

Edit `force-app/main/default/staticresources/cookieConsentConfig.js`. It ships with `mode: "observe"`, which
blocks and deletes **nothing**.

Keep it that way until your `registry` declares every cookie and storage entry your site needs, **including
those of Salesforce**. In `"enforce"` mode, anything undeclared is deleted, which can break sign-in or the site
itself. Browse the site as a guest and as a signed-in user, read the console warnings, declare the entries,
then switch to `mode: "enforce"`. LWS stores the entries of components under prefixed names such as
`LSKey-c$name`; Salesforce warns that this format
[can change](https://developer.salesforce.com/docs/platform/lightning-components-security/guide/lws-architecture.html).

### 3. Deploy

```sh
cd salesforce
sf org login web --alias my-sandbox
sf project deploy start --source-dir force-app --target-org my-sandbox
```

### 4. Load the script in the head markup

In Experience Builder, open **Settings > Advanced > Edit Head Markup**, add the lines for your site type near
the top, then publish the site.

**LWR sites**, with the
[privileged script tag](https://developer.salesforce.com/docs/platform/exp-cloud-lwr/guide/advanced-privileged-script.html)
and the [`{ basePath }` form](https://developer.salesforce.com/docs/platform/exp-cloud-lwr/guide/brand-custom-fonts.html)
of static resource URLs (type the braces and spaces as written):

```html
<x-oasis-script src="{ basePath }/sfsites/c/resource/cookieConsent"></x-oasis-script>
<x-oasis-script src="{ basePath }/sfsites/c/resource/cookieConsentConfig"></x-oasis-script>
```

Privileged scripts run asynchronously, so their order is not guaranteed: the configuration script waits up to
10 seconds for the library.

**Aura sites**:

```html
<script src="/sfsites/c/resource/cookieConsent"></script>
<script src="/sfsites/c/resource/cookieConsentConfig"></script>
```

This path comes from a
[third-party article](https://www.foxy-solutions.com/salesforce/communities-head-markup-external-javascript/),
not from Salesforce documentation. If it returns a 404, prefix it with your site path.

### 5. Content Security Policy

In **Settings > Security & Privacy**, Salesforce asks for **Relaxed CSP** for scripts added with the privileged
script tag, and notes that head markup
[may not work at stricter levels](https://help.salesforce.com/s/articleView?id=experience.community_builder_page_head.htm&language=en_US&type=5).
Relaxing CSP lowers the protection of your site: have it approved. Both scripts are static resources of the
site, so no extra script host should be needed.

### 6. Add the components

Drag them from the Components panel of Experience Builder, then publish.

- **Cookie Consent Button**
  - *Label*: text of the button.
  - *Forward analytics consent to Salesforce* (LWR only): dispatches the
    [`set-consent` interaction](https://developer.salesforce.com/docs/platform/exp-cloud-lwr/guide/event-consent-interactions.html)
    with the analytics choice, once a decision exists and then at each change, withdrawal included. Put the
    button on every page, for example in the footer: it only forwards while it is on the page.
- **Cookie Consent Gate**
  - *Category*: `functional`, `analytics` or `marketing`.

The gate is mostly meant for your own templates:

```html
<c-cookie-consent-gate category="marketing">
    <c-my-video></c-my-video>
    <p slot="fallback">Accept marketing cookies to watch this video.</p>
</c-cookie-consent-gate>
```

In your own components, use the service module:

```js
import { LightningElement } from "lwc";
import { connect, send } from "c/cookieConsentEvents";

export default class Example extends LightningElement {
  analytics = false;

  connectedCallback() {
    this.disconnect = connect(({ allowed }) => {
      this.analytics = allowed.analytics;
    });
  }

  disconnectedCallback() {
    this.disconnect();
  }

  openPreferences() {
    send("open");
  }
}
```

### 7. Optional: record choices on your server

Add `endpoint: "https://example.com/consent"` to the options in `cookieConsentConfig.js`. The request is made
by the script in the page. For another host, add it in **Setup > Trusted URLs** for Experience Builder sites,
allowing connections (`connect-src`), and let that server accept your site's origin (CORS).

## Limits

- **Not tested in a real org.** See the warning at the top.
- **Events across the LWS boundary are unverified.** Salesforce documents that an event `detail` crossing a
  sandbox boundary can be
  [proxied and arrive as `null`](https://developer.salesforce.com/docs/platform/lightning-components-security/guide/lws-proxies.html)
  (their example is a browser extension). Messages are therefore sent as JSON text, which should pass. If they did
  not, the components would stay in their refusing state. The banner does not depend on it.
- **LWR privileged scripts are the biggest unknown.** Salesforce says `<x-oasis-script>` runs in a special frame. If
  its `document` or `Storage` differ from those of the page, the script would not intercept the writes of the page.
  Check steps 1 and 5 below before relying on it.
- **The script may start late.** Code that runs before it, including Salesforce's own and, on LWR, anything
  loaded ahead of an asynchronous privileged script, is not intercepted. Refused entries are removed when the
  script starts, but what was already sent cannot be taken back. Load third-party tags through the module
  (`data-consent`), not directly.
- **Storage written inside LWS sandboxes** may not be intercepted at write time. It is found, under its
  prefixed name, at the next scan.
- **HttpOnly cookies** cannot be read or deleted by any script.
- **The gate hides, it does not block.** Content you put in it may still be created and load its resources
  while hidden. To prevent a request, render the element yourself from `connect()`, only once allowed.
- **Experience Builder** may not let you drop other components inside the gate: exposing slots as regions is
  documented for
  [layout components](https://developer.salesforce.com/docs/platform/exp-cloud-lwr/guide/get-started-layout.html),
  which the gate is not.
- **`set-consent`** informs Salesforce's own tracking on LWR sites. It deletes and blocks nothing by itself.

## Check in your sandbox

1. The banner appears on a published page, and `window.CookieConsent` exists in the console.
2. The button opens the preferences and gets the focus back when they close.
3. The gate switches when you accept and refuse.
4. With forwarding on, Salesforce receives the expected consent.
5. In `observe` mode the console lists the entries to declare. In `enforce` mode, sign-in and navigation work.

## Develop

```sh
cd salesforce
npm install
npm test   # fails under 100% statements, branches, functions or lines
```

Tests are excluded from deployment by `.forceignore`.

## Sources

- [Lightning Web Security architecture](https://developer.salesforce.com/docs/platform/lightning-components-security/guide/lws-architecture.html)
- [LWS and local storage](https://developer.salesforce.com/docs/platform/lwc/guide/security-lwsec-local-storage.html)
- [LWS proxies](https://developer.salesforce.com/docs/platform/lightning-components-security/guide/lws-proxies.html)
- [Analytics libraries and LWS](https://developer.salesforce.com/docs/platform/lwc/guide/security-lwsec-analytics.html)
- [Head markup in LWR sites](https://developer.salesforce.com/docs/platform/exp-cloud-lwr/guide/template-differences-markup.html)
- [Consent interaction](https://developer.salesforce.com/docs/platform/exp-cloud-lwr/guide/event-consent-interactions.html)
- [Component configuration file](https://developer.salesforce.com/docs/platform/lwc/guide/reference-configuration-tags.html)
