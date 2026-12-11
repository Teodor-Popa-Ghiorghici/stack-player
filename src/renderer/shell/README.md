# shell (B01)

Renderer half of the desktop shell. `index.js` mounts after boot: loads `shell` strings,
registers `shell.*` commands, restores the session, applies open requests from the main
process, wires navigator.mediaSession, and shows the frameless title bar when
`app.frame` is `frameless`. Pure logic lives in `src/shared/shell/` (session, media).
Main side: `electron/` (open, shell, tray, media keys) and `src/main/app/`.
