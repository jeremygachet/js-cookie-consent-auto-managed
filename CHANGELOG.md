# Changelog

## 0.1.0

First version.

- Detects cookie, `localStorage` and `sessionStorage` writes, lists and classifies them; unknown names are refused.
- Consent record with expiry, per category and vendor; observe mode.
- Blocks declared markup and known third-party hosts until consent.
- Accessible banner and preferences panel (French and English), compatible with a strict CSP.
- React, Vue and Stimulus adapters, Express/Connect middleware, `consentinel scan` for CI.
