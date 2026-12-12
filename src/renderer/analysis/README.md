# analysis · loudness meters, goniometer, spectrogram, DR (B26)

`analysis.show` (palette) opens the Analysis window; Escape or Close shuts it. While open:
- **Live loudness** (meter-worklet.js on a branch off the master analyser): BS.1770 momentary, short-term,
  integrated and range (B07 meter), true peak (B07), L/R correlation.
- **Goniometer / vectorscope** (draw.js): L/R pairs rotated 45 degrees, mono upright.
- **Spectrogram**: rolling, log frequency; a mark every second shows the live cutoff estimate (red = a cliff).
- **Analyse album** (`analysis.album`, args album id, default the playing album): DR score per track and for the
  album (classic DR meter rules, src/shared/analysis/dr.js), integrated loudness, true peak, the averaged
  spectrum's cutoff and a "possibly transcoded" flag for lossless files that end in a cliff between 11 and
  20.5 kHz. Service: src/main/library/analysis/ (cached in `<library dir>/analysis.json`).
Nothing runs while the window is closed. Test hook: `__stack.analysis()` → `{open, last}`.
