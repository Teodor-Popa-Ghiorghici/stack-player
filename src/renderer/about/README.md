# src/renderer/about · the About page (B24)

- `index.js` (`mountAbout`, from app2.js): version, Electron and Chromium versions (read from the user agent), the
  install folder, a table of every bundled component with its licence and where its text lives on disk, a button per
  component that shows the licence text in place, and the FFmpeg notice with the source offer.
- Data: `src/shared/about/components.js` (pure, tested against `vendor/ffmpeg/fetch.mjs`, `Cargo.lock` and
  `electron-builder.yml`). Add a bundled library there and the page, its test and the table follow.
- Licence texts: `electron/ipc/about.js` reads FFmpeg's and Electron's from beside the app (fixed ids, never a path
  from the page); VT323's is a plain file served like any module. Nothing is fetched from the network.
- `overlay.js` is the page chrome About and Help share (modal, Esc, focus back). `commands.js` registers
  `about.open`, `about.licence`, `help.open` (F1), `help.topic` and the close commands.
- Words: `locales/<lang>/about.json`. Spec: `tests/e2e/pages.e2e.mjs` (also axe).
