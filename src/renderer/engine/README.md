# Playback engine (B09)

`createEngine()` implements `src/contracts/engine.js`. Decoding is a bundled FFmpeg in the
main process (`src/main/decode/`, decision 009); PCM reaches an AudioWorklet over a
MessagePort; the legacy DSP chain (`chain/`, unchanged) follows; the test tap ends it.

```
file -> FFmpeg (main, one per playing/preloaded track) --MessagePort--> player-worklet
     -> headroom (B12) -> chain (EQ, amp, width, room, volume) -> limiter (B12) -> tap (test mode) -> destination
```

| File | What |
| --- | --- |
| `engine.js` | the contract: load, play, pause, seek, queue, devices, stages, setParam; face extras |
| `voices.js` | which decode is which track; the clock (worklet reports + the audio clock) |
| `player-worklet.js` | voices in play order, sample-accurate next-track switch, crossfade, declick, varispeed, credit back to the decoder |
| `decode-client.js` | asks main for a decode, returns its port and format |
| `output.js` | AudioContext at a rate + worklet + chain + tap; sleeps when paused |
| `xfade.js`, `stages.js` | pure: how two tracks join; the signal path list |
| `loudness/` | B12: ReplayGain per voice, automatic headroom, true-peak limiter, clip lamps (README there) |
| `devices.js`, `peaks.js`, `commands.js` | output devices, waveform peaks, `player.play`, `player.pause`, `engine.device` |

Behaviour worth knowing
- The context opens at the track's rate when a track is started by hand (44.1 kHz at
  least, for the chain's filters). A gapless join to another rate is resampled by FFmpeg
  (`stages()` shows it); Chromium resampling for the device shows as `os-resample`.
- Joins: gapless by default; the face's FADE switch crossfades (`engine.crossfade`
  fixed/smart, `engine.crossfadeSeconds`), never within an album in track order.
- The next track is decided once (`src/shared/queue/`) and decoded 20 s before the end;
  the next button uses it without a new decode. Repeat one loops gaplessly.
- Paused: the worklet ramps down, the context is suspended 0.4 s later (idle CPU).
- Files missing on disk (the fake library) play silence for their tagged length.
- Imported files go to main once as bytes (a temp file), then by key.
- `audible` events (play/seek to first sample + output latency) feed `npm run perf`.

Verify: `node --test "src/renderer/engine/*.test.js" "src/main/decode/*.test.js" "src/shared/queue/*.test.js"`,
`xvfb-run -a npm run listen -- decode gapless`, `xvfb-run -a npm run perf -- --library fixtures/gapless/flac`.
