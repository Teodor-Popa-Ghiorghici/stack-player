# src/main/output · native output (B20)

The main-process side of Exclusive and Bit-perfect playback. The renderer's native voices
(`src/renderer/engine/native/`) call `stack:output:call` (electron/ipc/output.js); events
come back on `stack:output:event`.

- `service.js`: one native player + one stack-out per device (`device` call swaps it).
- `player.js`: open (try the device, then let go), play (claim, feed), pause/seek (release
  with `X`, restart from the heard frame), preload (fed right after the current track's last
  byte: same format = gapless on the open device; another format = drain and reopen),
  device-lost (one reopen from the same place, else `fallback`), drained.
- `pcm.js` (pure): the format offered to the device and the fallbacks per mode;
  Bit-perfect = the file's own samples, a wider slot at most; Exclusive may convert rate,
  depth, channels (named in the signal path). FFmpeg and sidecar command lines.
- `feed.js`: FFmpeg to raw integer PCM (the bundled decoder has pcm_s16/24/32le since B20).
- `sidecar.js`, `frames.js`: the process and the wire format. `holder.js`: who holds a
  busy ALSA card (/proc/asound), for the fallback message.

Tests: `node --test "src/main/output/*.test.js"`; L5: `npm run listen -- native`.
