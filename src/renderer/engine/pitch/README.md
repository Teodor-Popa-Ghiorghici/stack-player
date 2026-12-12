# engine/pitch · speed with pitch kept (B26)

`pitch-worklet.js` sits between the player worklet and the DSP chain (output.js). The
player's varispeed moves pitch with speed; with `playback.keepPitch` on, this stage moves it
back by `1/speed` (src/shared/timestretch/pitchshift.js, two cross-faded delay taps, 50 ms
window, ~25 ms latency). At ratio 1 it is a plain copy, so speed 1 stays bit-perfect.

Engine API: `engine.setKeepPitch(on)`; `stages()` shows "pitch kept" on the speed row.
