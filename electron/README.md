# electron/

Main process only. `main.js` wires: paths (frozen userData) → log → offline switches →
`stack://app/` scheme → single-instance lock → window (sandboxed, contextIsolation, CSP,
navigation locked) → IPC.

- `resolve.js` pure URL → file mapping (tested under plain Node).
- `offline.js` request filter, permission denial, Chromium switches.
- `preload.cjs` exposes frozen `window.stack`: version, platform, testMode, quit, log, settings.
- `ipc/<area>.js` one file per area, registered in `ipc/index.js`. Channels: `stack:<area>:<verb>`.
