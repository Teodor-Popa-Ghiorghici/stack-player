# src/renderer/signalpath · output modes and the signal path panel (B20)

- `index.js` (`mountOutput`, from app.js at load): gives the engine a route
  (`engine.setRoute`, `src/renderer/engine/native/route.js`) that opens each track on the
  native path when `output.mode` is `exclusive` or `bitperfect`, stack-out exists, no
  sound-shaping DSP is on and the device has not failed since the mode was chosen
  (`src/shared/signalpath/route.js`). Otherwise Web Audio, with the reason. A change of
  mode, device or DSP moves the playing track across at the same place (`engine.reroute`).
  Level stages (volume, trim, ReplayGain, headroom, limiter) are held at unity natively.
- `engine.stages()` is wrapped: on the native path it lists file, decoder, any conversion,
  the bypassed DSP rows and the device (`src/shared/signalpath/stages.js`).
- `panel.js`: rows green (untouched) / amber (changes the sound) / grey (off) with detail
  and reason; verdict line names what processes the sound; mode buttons; device list.
  Overlay (`output.signal-path`, Ctrl+Shift+O) and layout panel `signal-path`.
- Commands: `output.exclusive` (one-click toggle, releases the device at once),
  `output.mode`, `output.mode-shared|exclusive|bitperfect`, `output.device`. Settings
  `output.mode`, `output.native`, `output.device`. Words: `locales/<lang>/output.json`.
- Spec: `tests/e2e/signalpath.e2e.mjs`.
