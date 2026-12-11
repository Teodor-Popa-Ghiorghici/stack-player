# electron/

Main process only. `main.js` wires: paths (frozen userData) → log → offline switches →
`stack://app/` scheme → single-instance lock → window (sandboxed, contextIsolation, CSP,
navigation locked) → IPC.

- `resolve.js` pure URL → file mapping (tested under plain Node).
- `offline.js` request filter, permission denial, Chromium switches.
- `preload.cjs` exposes frozen `window.stack`: version, platform, testMode, quit, log, settings.
- `ipc/<area>.js` one file per area, registered in `ipc/index.js`. Channels: `stack:<area>:<verb>`.

## B01 shell
- `args.js` (pure) argv -> paths + mode; `open.js` resolves them (src/main/app/) and sends
  `stack:shell:open` once the renderer calls `stack:shell:listen`.
- `portable.js` (pure) portable-mode userData; `window-place.js` (pure) per-display placement,
  `window-state.js` reads displays and saves `window.json` (v2).
- `shell.js` close-to-tray, flush-before-close (`stack:shell:flush` / `flushed`), prefs from
  the renderer (`stack:shell:prefs`), window controls; `tray.js`, `media-keys.js`.
- `assets/` window and tray icons (made by build/make-icons.mjs).
