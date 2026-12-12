# tools/listen · tools/fixtures · src/renderer/engine/tap (B04)

Audio is checked by numbers. Fixtures are generated (never real music), the app decodes or
plays them, the analyzers measure the result, and suites print a table and fail on thresholds.

## Fixtures (`npm run fixtures [-- --tracks 20000 --only gapless,tags --force]`)
ffmpeg on PATH (or `STACK_FFMPEG`). Deterministic; each set in `fixtures/<set>/` has a
`manifest.json` and a `.stamp` (hash of generator sources + ffmpeg version + options), so
unchanged sets are skipped. All sets build in about 3 s; 20 000 library tracks in about 2 s.

| Set | Contents |
| --- | --- |
| gapless | 30 s tone + sweep (`reference.wav`) cut at 441037 / 882653 into 3 tracks: wav, aiff, flac, alac, wavpack, mp3 (LAME header), aac (edit list), opus (48 kHz), vorbis |
| loudness | pink noise at -23 / -14 / -9 LUFS, FLAC + MP3, untagged and `-rg` (ReplayGain 2.0, track + album) |
| sweeps | log sweep (4 s) and impulse at 44.1/48/96/192 kHz, 16/24 bit WAV |
| edges | silence-edged tracks (1 s lead, 2 s tail fade, positions in manifest); `hot.wav`/`hot.flac` (0 dBFS samples, +3 dBTP) |
| tags | full tag model in FLAC, MP3 (ID3v2.4 + USLT + SYLT + APIC), M4A (©lyr, covr), Ogg, Opus; sidecar.lrc, enhanced.lrc; cover.png/jpg, folder.jpg; manifest lists what each format can't hold |
| library | N tiny silent FLAC/MP3 files with varied tags (default 200), `manifest.json` has every path and tag |

## Analyzers (`tools/listen/lib/`, pure, tested)
wav io, fft, `level` (peak, 4x true peak, RMS, DC), `loudness` (BS.1770 integrated and
short-term, through the app's own `src/shared/dsp/r128.js`), `clicks` (per-block LPC
residual vs block median), `gaps` (silence runs, join checks), `nulltest` (with lag search
and gain), `response` (sweep magnitude, 1/3 octave), `format` (effective bit depth).
CLI: `node tools/listen/analyze.mjs out.wav [--ref ref.wav] [--joins a,b] [--max-lag n] [--json]`.

## Render (`node tools/listen/render.mjs in out.wav [--path sidecar|ffmpeg]`)
`sidecar` decodes through the app's decode service (B09: bundled FFmpeg in the main
process, PCM over the MessagePort the engine's worklet reads, MP4 end trims applied) at the
file's own rate; `ffmpeg` (the system's) is the reference.

## Tap (`src/renderer/engine/tap/`)
Engines connect their last stage with `insertTap(ac, last, ac.destination, bridge.testMode)`.
In test mode `window.__stack.tap.start({seconds})` / `.stop()` return
`{sampleRate, channels}` (the contract's shape; `recordTap()` in `tools/listen/app.mjs`
brings it to Node, `encodeWav` writes the 32-bit float WAV). Use a null sink with
`new AudioContext({sinkId: {type: 'none'}})` when `STACK_AUDIO_SINK=none`.

## Suites (`npm run listen [-- tap decode gapless loudness dsp eq]`)
Need `npm run fixtures` first. Rows: `pass`, `FAIL ...` (exit 1), `pending (Bxx)` (engine
feature not built), `known (Bxx, why): ...` (tracked gap, `suites/index.mjs` KNOWN, empty
since B09). The gapless suite also plays each join through the real engine (queue, worklet,
DSP chain at unity) and records it with the tap: the recording must null against the
decoded tracks joined end to end below -90 dBFS; a crossfade row checks the overlap. Report: `artifacts/listen/report.json`, failing residuals
as WAV beside it.
The loudness suite (B12, `suites/loudness-engine.mjs`) adds the fixtures to the app's library,
lets the background scan measure the untagged ones, and plays each through the engine: track
mode within 0.5 LU, album mode keeps the in-album differences, the hot track with every EQ
preset (+ BASS, LOUD) stays <= -1 dBTP with the clip lamp dark; a control row with the
limiter off must light it.
The eq suite (B17, `suites/eq.mjs`) plays the 4 s sweep through the engine at 44.1 and 48 kHz:
with the EQ bypassed the recording must null against the decoded sweep (<= -140 dB); with each
of the three sample AutoEq files (src/shared/dsp/testdata/) the measured third-octave response
(EQ'd recording over the bypassed one) must match the B07 curve and the B07 filter run offline
on the same input within 0.2 dB, 20 Hz to 20 kHz; polarity (both) nulls against the inverted
input. A silent track follows the sweep so the context keeps running while the filters ring out.
