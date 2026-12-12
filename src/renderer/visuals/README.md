# Visuals (B21)

`mountVisuals(...)` from app.js; `create()` gives a visual for any host (the `visuals` layout
panel, Theater). Pure parts: `src/shared/visuals/` (log bands, peak hold, styles, frame gating,
particles, spectrogram colour ramp).

| File | What |
| --- | --- |
| index.js | panel `visuals` (a click steps to the next), `visuals.*` commands |
| visual.js | one canvas, 1 px per CSS px; reads `engine.analysers.an`; the frame loop and its gates; `stats()` |
| draw_a.js | mirrored, bargraph, scope, circular (bars round the art) |
| draw_b.js | spectrogram (320 x 160 ring, stretched), particles (420), bars over art |

- Styles (`nowplaying.visual`): the rack's three first (mirrored, bargraph, scope), then
  spectrogram, circular, particles, art-bars. Inks are the theme's face inks (`face.P`).
- Cost: frames run only when on screen (IntersectionObserver), the page visible, music playing
  and not frozen (`nowplaying.visualPaused`); otherwise one still frame and nothing more.
  Reduced motion (`html.a11y-reduce`): 4 frames a second.
- Commands: `visuals.next` (Shift+V), `visuals.prev`, `visuals.style <id>`, `visuals.style-<id>`, `visuals.pause`.
- Measured (cloud xvfb, software GL, Theater 1280 x 720): 52-60 fps every style; see docs/handoff/B21.md.
