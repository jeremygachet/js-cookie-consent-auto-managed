const { jestConfig } = require("@salesforce/sfdx-lwc-jest/config");

module.exports = {
  ...jestConfig,
  // cookieConsent.js is the library's build output, tested at the root of the repository.
  collectCoverageFrom: [
    "force-app/**/*.js",
    "!**/__tests__/**",
    "!force-app/main/default/staticresources/cookieConsent.js",
  ],
  coverageThreshold: { global: { branches: 100, functions: 100, lines: 100, statements: 100 } },
};
