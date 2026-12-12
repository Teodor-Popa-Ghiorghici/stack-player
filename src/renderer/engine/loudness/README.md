# Loudness and clipping (B12)

Steady volume between albums and no clipping. `mountLoudness()` (app.js) hands the engine a
loudness object before its output opens (`engine.setLoudness`); the engine asks it for each
track's gain and for the stage around the legacy chain.

```
FFmpeg -> player worklet (x ReplayGain, per voice) -> headroom gain -> chain (EQ ... volume)
       -> limiter worklet (true peak -1 dBTP, clip watch) -> tap -> output
```

| File | What |
| --- | --- |
| `decide.js` | pure: a track's gain from `track.gain` (tags or the scan), mode resolved against the queue (auto = album gain inside an in-order run of one album), preamps, clipping prevention, clamp -30..+20 dB |
| `headroom.js` | pure: the tone controls (8-band EQ, BASS, LOUD) as bands; their summed curve's highest boost (`headroomDb`, B07) |
| `lamp.js` | pure: clip and limiting lamps from the limiter's reports, 1.5 s hold, `clips` counter for tests |
| `limiter-worklet.js` | AudioWorklet `stack-loudness`: B07 `createLimiter` (imports work in worklets), passthrough when off, samples at full scale counted after it |
| `stage.js` | the Web Audio nodes; follows `chain.apply` so headroom tracks every knob |
| `index.js`, `commands.js` | settings, commands, `stages()` entries, the background scan trigger |

Behaviour worth knowing
- ReplayGain is applied per voice in the player worklet, so a gapless join or a crossfade
  changes gain on the exact frame the track changes; a changed setting eases in (~10 ms).
- Gain 1 is a multiply by 1: lossless playback at unity stays bit-exact (gapless suite).
- Headroom covers tone boosts only. TRIM and VOLUME are levels: the limiter catches them.
- The limiter delays the sound by `latency` frames (about 1.7 ms at 48 kHz); the clock does
  not subtract it (below a lyrics frame).
- Lamps on each VU meter, drawn only while lit: red = a sample reached full scale after the
  limiter (clipping), amber = the limiter is taking more than 0.5 dB.
- Untagged tracks get measured gain from the library's background scan
  (`src/main/library/scan-r128/`): on start, after a library scan that added or changed
  files, or with the `loudness.scan` command. Queued tracks pick it up when it lands.

Settings (`loudness.*`): `mode` off/track/album/auto (default auto), `preamp`, `untagged`,
`preventClipping`, `headroom`, `limiter`, `scan`. Commands: `loudness.mode` (cycles, or takes
a mode), `loudness.mode-<mode>`, `loudness.limiter`, `loudness.headroom`,
`loudness.prevent-clipping`, `loudness.scan`, `loudness.stop-scan`, `loudness.write-tags`.

Verify: `node --test "src/renderer/engine/loudness/*.test.js" "src/main/library/scan-r128/*.test.js"`,
`xvfb-run -a npm run listen -- loudness gapless`.
