# B08 plan (native output spike)

1. Research the three options (A Rust sidecar, B napi-rs addon, C Web Audio only) for
   WASAPI exclusive and ALSA hw:/PipeWire: which crates really do exclusive, latency,
   gapless, device loss, sleep/wake, size, CI build time, where the DSP runs.
2. Prototype the top choice (A) in spikes/native-output/: a small Rust process that reads
   framed PCM from stdin (format, data, end-of-track) and writes it untouched to an ALSA
   PCM, queueing the next track before the current ends (gapless).
3. Prove bit-perfect on Linux without a sound card: a 24/96 WAV (two tracks) goes through
   the sidecar into an ALSA `file` plugin PCM (no `plug`, no conversion); sha256 of the
   capture must equal sha256 of the WAV data chunks. Try snd-aloop where the kernel allows.
4. Measure: start latency, sidecar size, release build time; estimate Windows numbers.
5. Write docs/decisions/005-native-output.md (60 lines max) with the recommendation and
   the B20 plan, plus docs/handoff/B08.md. Nothing goes into src/.
