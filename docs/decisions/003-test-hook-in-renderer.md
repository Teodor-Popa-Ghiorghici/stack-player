# 003 · The test hook is installed by the renderer, not the preload

Date: 2026-12-10 · Prompt: B00

- The playbook says "preload exposes window.__stack". The preload cannot reach the renderer's
  command registry or engine across context isolation, so it only exposes `stack.testMode`;
  `src/renderer/app.js` installs `window.__stack` (src/contracts/testhook.js) when it is true.
- `testMode` is true only when the app runs with `STACK_TEST=1`.
