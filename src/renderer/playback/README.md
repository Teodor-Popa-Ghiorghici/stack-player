# playback · quick skip, speed with pitch kept, sequence wait (B26)

- **Quick skip**: the face's seek commands (`player.seek-forward|back[-long]`, arrows and
  Shift+arrows) jump by `playback.skipShort` / `playback.skipLong` seconds. Commands
  `playback.skip-short` and `playback.skip-long` cycle 5, 10, 15, 30, 60 s
  (src/shared/playback/skip.js) and say the new length on the LCD.
- **Speed with pitch kept**: `playback.keep-pitch` toggles `playback.keepPitch`; the speed
  knob then changes tempo only (src/renderer/engine/pitch/, src/shared/timestretch/).
- **Sequences**: `playback.wait` (one second) can be a step in a button's sequence (B19's
  inspector), e.g. "EQ preset 3, wait, play".
- Test hook: `__stack.playback()` → `{keepPitch, short, long}`.
