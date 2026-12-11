# src/shared/dsp/

Pure maths for every sound feature (B07). No DOM, no Node APIs, no allocation inside
`process()`: the same files run in Node tests, the renderer and an AudioWorklet.

| File          | Gives                                                                                                                                                    | Used by                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| biquad.js     | RBJ designs `coefficients(band, sr)` (peaking, low/high shelf, low/high pass), `coefsDb`, `chainDb`, `curve()` for drawing, `createChain()` block filter | B09, B17                |
| graphic.js    | `graphicBands(gains)` 8 knobs → parametric bands (shelf ends, peaking middle), `graphicGains()` back                                                     | B02, B17                |
| autoeq.js     | `parseEqApo(text)` → `{preamp, bands, warnings}` (AutoEq ParametricEQ.txt / Equalizer APO), `formatEqApo()`                                              | B17                     |
| preamp.js     | `headroomDb(bands, sr)` highest boost of the summed curve, `autoPreampDb()`                                                                              | B12, B17                |
| kweight.js    | BS.1770 K-weighting at any rate, channel weights                                                                                                         | r128.js                 |
| r128.js       | `createLoudnessMeter()` momentary, short-term, gated integrated, LRA, max M/S; `albumLoudness()`                                                         | B12 scanner, B21 meters |
| truepeak.js   | 4x oversampling (48 taps per phase) `truePeak()`, `createTruePeakMeter()`, `createUpsampler()`                                                           | B12, limiter            |
| replaygain.js | `rgGainFromLufs()` (-18 LUFS ref), `resolveMode()` (track/album/auto/off), `rgDecide()` preamps + clipping prevention                                    | B12                     |
| limiter.js    | `createLimiter({sampleRate, channels, ceilingDb})` look-ahead true-peak limiter, `latency`, `reduction()`                                                | B12 worklet             |
| crossfeed.js  | Bauer (bs2b) crossfeed, strength 0-3 (`CROSSFEED_LEVELS`), `createCrossfeed()`                                                                           | B17                     |

Notes

- Band shape: `{type, freq, gain, q, on?}`, type names match Web Audio's BiquadFilterNode.
  Web Audio shelves ignore Q (fixed at 1/√2); other shelf Q values need `IIRFilterNode` or
  a worklet fed from `coefficients()`.
- Graphic EQ default frequencies (60 … 15000 Hz) are placeholders until B02 passes the
  legacy app's own list through `graphicBands(gains, {freqs})`.
- Auto ReplayGain picks album gain for a track inside a run of ≥ 2 queued tracks from the
  same album (album + album artist) in ascending disc/track order.
- Limiter delays audio by `latency` samples (≈ 1.7 ms at 48 kHz); the engine adds it to
  its clock. It detects at 8x (48-tap interpolator) and holds -1 dBTP on the BS.1770 4x meter
  and on an independent 32x reference for tones up to 0.45 fs. White noise right up to
  Nyquist can still read about 0.05 dB over on an ideal reconstruction.

Tests: `node --test "src/shared/dsp/*.test.js"` (EBU Tech 3341 cases 1-6, 9, 10, 12, 13,
15-19 and Tech 3342 LRA cases are generated in the tests; sample EQ files in testdata/).
