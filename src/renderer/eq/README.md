# src/renderer/eq/ · EQ editor (B17)

`mountEq(...)` from app.js at module load (the engine's output must open with the EQ
stage in it): makes `createEq` (src/renderer/engine/eq/), hands it to `engine.setEq`,
follows settings, the playing track and `engine.device`, registers the commands, the
overlay and the layout panel `peq`.

| File | What |
| --- | --- |
| index.js | mount, overlay (`eq.editor`, Ctrl+Shift+E; `eq.editor 'import'` opens the import box; `eq.close`), panel `peq` |
| editor.js | the editor: profile bar, "chosen by" + pin buttons, curve, preamp, band table, stereo tools, AutoEq paste box; drop a .txt anywhere on it |
| canvas.js | the curve: drag a handle (frequency, gain), wheel over it (Q), double-click (new band), Delete, arrows (Shift: finer). Square handles are the face's knobs |
| geom.js | pure: axes, handles, hit testing, drag and wheel maths |
| eq.css | styles, on the overlay variables themes set |

- Drawn on change only (`eq.events.changed`, settings): nothing runs while it sits still.
- Every handler turns its event into a command (`eq.band-set`, `eq.knob`, `eq.import` ...).
- Test hook: `__stack.eq` = `{eq, open, close, isOpen, handleAt(kind, i)}`.
- Spec: `tests/e2e/eq.e2e.mjs` (`EQ_SHOTS=<dir>` saves a screenshot).
