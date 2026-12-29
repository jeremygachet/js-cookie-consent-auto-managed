# Contributing

```sh
npm install                       # also builds dist/
npm run typecheck && npm test     # unit tests; coverage must stay at 100 %
npx playwright install chromium
npm run build && npm run smoke && npm run test:e2e
cd salesforce && npm ci && npm test
```

- Read [docs/design.md](docs/design.md) before changing how an entry is treated. One rule must survive any change: **an
  unknown name is never allowed automatically**.
- Write the test first. Do not add coverage exceptions.
- Code, comments and documentation are in English. Document every exported symbol.
- No runtime dependency.
- A new vendor goes in `src/signatures.ts`, with a link to its public cookie documentation in the pull request. Keep hosts
  narrow, since `autoBlock` acts on them, and give the purpose in the five languages.
