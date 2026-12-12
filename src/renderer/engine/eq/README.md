# src/renderer/engine/eq/ · parametric EQ, engine side (B17)

```
player worklet -> headroom gain (B12) -> EQ worklet (this) -> legacy chain (trim ... volume) -> limiter (B12) -> tap
```

| File | What |
| --- | --- |
| eq-worklet.js | `stack-eq` AudioWorklet: preamp, profile bands + the 8 knobs (B07 `coefficients()`, the same TDF-II float64 loop as `createChain`, state carried to a new plan with as many bands), Bauer crossfeed, swap, polarity. An identity plan copies samples untouched (bit-perfect bypass); a new plan crossfades over 10 ms |
| stage.js | puts the worklet at the chain's input (mutates `chain.input` / `chain.apply`, like B12's stage); the chain is told its knobs are off and the knobs run here |
| model.js | pure: profile shape (≤ 20 bands, preamp, auto), AutoEq import/export, `knobBands()` (the legacy chain's freqs and Q), `matchDb()` for A/B, `plan()` = what the worklet runs |
| pick.js | pure: which profile plays — album pin > genre pin > device pin > `eq.profile`; `newId`, `dropProfile` |
| commands.js | `eq.*` commands, every change through settings. Picking or importing a profile (or editing while flat) puts it in the slot that chose the playing one (album, genre or device pin, else `eq.profile`), so it is heard at once |
| index.js | `createEq({settings, t})`: `stage()` for the engine, `stages()` rows, `active()`, `plan()`, `setDevice/setTrack/setCompare`, `events.changed` |

- The face's 8 knobs are the graphic view: `engine.params().eq` still holds them; their
  bands are `knobBands()` and run in the worklet beside the profile. B12's headroom
  (`toneBands`) sees exactly the same bands (model.test.js checks it); the profile's own
  boost is covered by its automatic preamp.
- A/B (`eq.compare`, or the face's A/B button `P.ab`): profile, knobs and preamp out; the
  bypassed sound is lowered by `matchDb()` (pink-noise loudness of the EQ) when
  `eq.levelMatch`, never raised. Crossfeed, swap and polarity stay in while comparing.
- `stages()` rows: `peq`, `peq-preamp`, `eq` (knobs), `compare`, `crossfeed`, `swap`,
  `polarity`; each `bitPerfect: !active`. They replace the chain's old `eq` row.
- Settings `eq.*` (src/shared/settings/schema/eq.js): `on`, `profile`, `profiles`,
  `devices`, `albums`, `genres`, `crossfeed`, `swap`, `invert`, `levelMatch`.

Tests: `node --test "src/renderer/engine/eq/*.test.js"` (the worklet runs in Node with a
stubbed AudioWorkletGlobalScope). Through the engine: `npm run listen -- eq`.
