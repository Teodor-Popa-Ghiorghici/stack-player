# 002 · Stack and layout

Date: 2026-12-10 · Prompt: B00

- Electron 44.x, plain ES modules + JSDoc checked by `tsc` (strict, `noImplicitAny` off), no bundler.
- Files are served as-is from `stack://app/`; only `src/`, `locales/`, `themes/` are reachable,
  and `src/main/` (Node-only) is refused.
- Tests: `node:test` for pure modules (`*.test.js` beside the code), Playwright `_electron`
  driven by `node:test` for e2e (`tests/e2e/*.e2e.mjs`). No `@playwright/test` runner.
- Why: see docs/build-playbook.md section 1.2.
