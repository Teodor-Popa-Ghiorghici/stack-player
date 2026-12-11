# Native output spike (B08)

Throwaway prototype for `docs/decisions/008-native-output.md`. Not part of the app: nothing
in `src/`, `electron/` or the build imports it. B20 moves `sidecar/` to `native/stack-out/`.

- `sidecar/`: `stack-out`, reads framed PCM on stdin and writes it untouched to ALSA (Linux)
  or WASAPI exclusive (Windows). Frames `[kind u8][len u32 LE][payload]`: `F` format
  (rate u32, channels u16, bits u16, container bytes u16, float u8), `D` PCM, `E` end of
  track, `X` stop and release now, `Q` quit after drain. Events: JSON lines on stdout.
- `drive.mjs`: plays WAVs through it and checks the captured bytes by sha256.
- `run.sh`: builds, generates 24/96 and 16/44.1 WAVs with ffmpeg, runs every case.
