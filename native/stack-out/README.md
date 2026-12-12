# stack-out · the native output sidecar (B20)

Plays PCM to a device held exclusively: ALSA (`hw:` names reach the card with no plug,
dmix or resampling) on Linux, WASAPI exclusive (event driven) on Windows. Not cpal: its
WASAPI backend is shared-only. Decision: `docs/decisions/008-native-output.md`.

- Frames on stdin `[kind u8][len u32 LE][payload]`: `F` format (rate u32, channels u16,
  bits u16, container bytes u16, float u8), `D` PCM, `E` end of track, `X` stop now and
  release the device, `Q` quit after drain. Same format after `E`: the device stays open
  (gapless). 24 bits packed are moved to 32-bit slots when the card asks (lossless).
- JSON lines on stdout: `ready`, `open` (one answer per `F`, `kept` when unchanged),
  `error` with `code` busy / format / open (answers to `F`) or device-lost, `started`,
  `pos` (frames heard since the last `X`), `track-end`, `released`, `drained`.
- `--list` prints devices; `--paced` gives a clockless device (the ALSA `file` tap) a
  real-time clock, for tests only.
- Build: `cargo build --release` (Linux needs `libasound2-dev`). Tests: `cargo test`.
  Windows check from Linux: `cargo check --target x86_64-pc-windows-gnu`.
- Electron main drives it from `src/main/output/`; packaged as `resources/bin/stack-out`.
