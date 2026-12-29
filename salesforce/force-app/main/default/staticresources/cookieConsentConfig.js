/*
 * Configuration of cookie consent for a Salesforce site. Edit it, then deploy it again.
 * It runs in the page, after or before cookieConsent.js, in either order.
 */
(function () {
  "use strict";

  /** Options given to `createCookieConsent`. */
  var options = {
    // "observe" lists and warns without blocking or deleting anything. Declare the cookies of your site,
    // Salesforce's included, before changing it to "enforce".
    mode: "observe",
    registry: [
      // { name: "my_cookie", category: "necessary", purpose: "Keeps you signed in" },
    ]
  };

  /** Attempts left to find the library: 400 times 25 ms, that is 10 seconds. */
  var attempts = 400;

  (function start() {
    if (window.CookieConsent) {
      window.CookieConsent.createCookieConsent(options).start();
    } else if (--attempts > 0) {
      setTimeout(start, 25);
    } else {
      console.error("[cookie-consent] the cookieConsent static resource did not load.");
    }
  })();
})();
