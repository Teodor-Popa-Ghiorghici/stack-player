# src/renderer/lyrics/ (B13)

The lyrics panel: layout panel `lyrics` (preset Lyrics First, or any layout naming it).

| File | What |
| --- | --- |
| index.js | `mountLyrics(...)` from app.js: registers the panel (at import, before the layout's first render), the `lyrics.*` commands and the test hook |
| controller.js | the playing track's lyrics: looked up on every `track` event through `bridge.lyrics.find` (src/main/lyrics), state, offset (saved 0.5 s after the last change) |
| model.js | pure, tested: `toDoc` (lifts the file's `[offset:]` into the slider), follow / Back to now (4 s), `lineWindow`, `estimateLine` (plain lyrics), `seekTarget`, `isDuet` |
| lines.js | the line elements: only the window around the anchor exists; the strip glides so the anchor sits one third down |
| panel.js | the panel: badge (Synced / Not synced / Loading / No lyrics), Back to now, view, gap dots, offset slider, translation toggle |
| lyrics.css | looks; colours and font from theme tokens; reduced motion (`html.a11y-reduce`, B22) jumps |

- The lit line is `pickLine(doc, engine.clock(), offset)` (src/shared/lyrics) each animation
  frame. Frames run only while the panel is mounted, the window is visible and the engine
  plays; a pause, seek, track or offset change draws one frame.
- Commands: `lyrics.show` (switches to Lyrics First when no lyrics panel is shown),
  `lyrics.seek-line i` (click, or Enter on the view for the cued line), `lyrics.back`, `lyrics.scroll d` (lines; wheel and arrow keys),
  `lyrics.offset s`, `lyrics.sooner`, `lyrics.later`, `lyrics.translation`, `lyrics.estimate`,
  `lyrics.reload`. Settings: `lyrics.translation`, `lyrics.estimate`, `lyrics.align` (auto | start | center | end).
- Test hook: `__stack.lyrics()` → `{state, source, offset, lines, panel, lit, rendered, index,
  active, gap, pos, following, frames}`; `pos` is the clock the last frame was drawn at.
  `__stack.lyricsHold(ms)` delays lookups (to see Loading).
