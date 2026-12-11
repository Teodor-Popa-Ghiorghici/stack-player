# The rack face, the legacy engine and the library tab (B02)

The gift project's Stack (Holytron `apps/hifi/`), copied and split by concern, with every
TempleOS dependency cut. B09 replaces the engine, B10 the library tab, B11 and B14 move the
handlers and strings onto commands and `t()`.

| Folder | What | From the gift |
| --- | --- | --- |
| `src/renderer/engine/chain/` | The Web Audio chain (trim, 8-band EQ, bass, loudness, width, balance, rooms, surface noise, mono, A/B), unchanged. B09 replaced `createLegacyEngine()` with `createEngine()` (src/renderer/engine/README.md); the extras the face reads stay: `analysers`, `peaks()`, `duration()`, `params()`. The face draws only on change (B09 idle budget): `X.kick()` wakes it | index.js "signal path" |
| `src/renderer/face/` | `mountFace()`: the 480 x 386 canvas face (transport, disc, LCD, amp, VU, phase, spectrum, scope, scrubber, shelf list) and the chin | index.js drawing, input, knobs, presets |
| `src/renderer/legacy/` | `mountStack()`: the tab strip, the face and the LIBRARY tab (list, grid, albums, sources, mini player); `imports.js` (files brought in by hand, in memory); `shelf_source.js` (contract tracks -> the gift's disc records); `commands.js` | lib_ui.js, lib_rows.js, lib_albums.js, shelf.js, style.css |
| `src/shared/palette/` | `palette.js` (the label's colours -> the face's inks), `inks.js` (HFP) | palette.js, discs.js HFP |

- The face sets its knobs on the engine each frame with `setParam(stage, key, value)`;
  keys are `chain.js` `ChainParams` (stage `transport` for repeat, shuffle, fade, auto).
- The queue is the folder a disc is in, or the list it was played from (the gift's rule).
- A track whose file cannot be read yet (the fake library) plays as silence for its tagged
  length; a file that will not decode is skipped.
- Commands (B11): every action on the face is one, in `face/commands.js` and
  `commands_more.js` (labels in `locales/en/commands.json`). `gestures.js` turns mouse and
  wheel events into `{id, args}`; `input.js` and `chin.js` only run them. Keys come from
  the keymap (`src/renderer/keys/`). `BUTTONS` maps a face button to its command. Test mode
  only: `legacy.load-fake-library` (FakeLibrary data).
- Settings: `face.*` in `src/shared/settings/schema/face.js`.
- Themes (B18): every ink is `F.P.<ink>` (tokens `face.*`), set by `look()`; text uses `F.font` and `F.FS`; the metal and glass call `F.texture`. No new colour literals: add a token instead.
- Words (B14): every word is a `face:` key in `locales/<lang>/face.json`. Draw a label as
  `{k: 'face:...', p}` (button, knob, unit, TXT): it is condensed to fit its place and
  recorded in `F.labels` for right-click Rename and the pseudo-locale check. `say(key, params)`.
- Layout (B19): `face.part(name, host)` shows one part of the face (views.js `PARTS`) in a panel, copied from
  the face's room after each frame; the pointer is mapped back, so every control works in a part. `setAway(ids)`
  leaves those buttons' slots empty (moved to a toolbar or the tray); `route({press, alt})` lets the layout say
  what a face button runs. The chin's buttons are drawn by the layout into `chinDock`. The LCD flags are spaced
  six pixels a letter (the gift's rule) whenever the words fit that way, so the Hi-Fi Rack matches the B02 shots.
