# B04 plan (draft, removed before merge)

1. tools/listen/lib/: pure WAV io, FFT, peak/true peak/RMS/DC, R128 loudness (local copy
   until B07's src/shared/dsp/r128.js), clicks, gaps, null test, sweep response, format; tests beside.
2. tools/listen/analyze.mjs: CLI over lib (table or JSON).
3. tools/fixtures/: signal generators (pure, seeded), ffmpeg encode, own ID3v2 and FLAC
   metadata writers (USLT/SYLT, fast 20k-track library); sets gapless, loudness, sweeps,
   edges, hot, tags, library; cache stamp per set = hash of generator files + ffmpeg version.
4. src/renderer/engine/tap/: AudioWorklet passthrough recorder + attachTap() for engines;
   installed into window.__stack.tap by two lines appended to app.js (test mode only).
5. tools/listen/render.mjs: decode path only (today: Chromium decodeAudioData in the app,
   the LegacyEngine decoder) to float WAV; reference = ffmpeg.
6. tools/listen/run.mjs: suites tap, decode (L1), gapless (L2), loudness (L3), dsp (L4);
   engine-dependent parts print "pending".
7. CI (Linux): npm run fixtures + npm run listen, timed. Handoff + READMEs.
