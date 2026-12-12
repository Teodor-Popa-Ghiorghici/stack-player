# src/renderer/a11y · accessibility (B22)

Keyboard, screen reader and low-vision use of the player. Pure logic is in `src/shared/a11y/`
(tested); settings in `src/shared/settings/schema/a11y.js`; words in `locales/<lang>/a11y.json`.

| File | What |
| --- | --- |
| `index.js` | `mountA11y()`: wires everything below (app.js mounts it after `ready`) |
| `mirror.js` | a transparent layer over a face canvas: one `<button>` or `role=slider` per control the face drew (F.hits), placed over it, in the rack's reading order (`shared/a11y/controls.js` ORDER). Pointer events pass through to the canvas |
| `describe.js` | each control's role, name (the command's label, or `a11y:knob.*`), value text, pressed/current state, and what Enter/Space/arrows run (`face.knob`, `player.seek`, `face.play-disc`, ...) |
| `library.js` | the library list as a listbox of options; `aria-activedescendant` follows the row with `.focus`; selected rows say so |
| `fields.js` | fields labelled only by the word beside them (theme editor) get `aria-labelledby` |
| `labels.js` | the area's own container names, in hidden elements via `aria-labelledby` (an `aria-label` holding an app word would catch B14's right-click > Rename) |
| `live.js` | one polite live region: "Now playing" on a track change (once per track), the UI scale on change; never per lyric line or clock tick |
| `commands.js` | `a11y.scale-up` (Ctrl+=), `a11y.scale-down` (Ctrl+-), `a11y.scale-reset` (Ctrl+0), `a11y.tab-key`, `a11y.motion`, `a11y.announce` |
| `a11y.css` | the two-tone focus ring (keyboard use only: `html.a11y-kbd`), 24 px minimum for command buttons, reduced motion |

- **Keys.** `keys/index.js` asks `guards` before the keymap takes a plain key: Tab and Shift+Tab move focus
  (setting `a11y.tabKey: 'screens'` gives back the gift's PLAYER/LIBRARY toggle), Space/Enter press a focused
  button, arrows/Home/End/PageUp/PageDown turn a focused slider. On the bare canvas every face key works as before.
- **Mirrors follow the layout**: the whole rack, and every `canvas.facepart` a layout panel shows; outside the Hi-Fi
  Rack the off-screen full face is `inert`. Face canvases are `role=img`, out of the Tab order (still focusable by code).
- **UI scale** is the window's zoom (`bridge.a11y.zoom`, preload `webFrame.setZoomFactor`), 75-200 % in the steps of
  `shared/a11y/scale.js`; canvases stay sharp because devicePixelRatio follows it.
- **Reduced motion**: `a11y.motion` `system` (follows `prefers-reduced-motion`) | `reduce` | `full`. The disc and the
  LCD marquee hold still; CSS animations and transitions stop.
- **Meters and colour**: every meter has position or a number besides its colour (VU needle and the lit OVER LED,
  phase marker on a -1..+1 scale with its value printed, spectrum by height).
- Tests: `node --test "src/shared/a11y/*.test.js"`; `xvfb-run -a node --test tests/e2e/a11y.e2e.mjs`;
  axe is in `tools/observe/lib/axe.mjs` and runs in the O1 tour after every screenshot.
