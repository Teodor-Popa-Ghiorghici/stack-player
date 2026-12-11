# Layout (B19)

`mountLayout(...)` from app.js, once the face, keys and theme are up. The model is pure, in
`src/shared/layout/` (see its README); this folder puts it on screen.

| File | What |
| --- | --- |
| index.js | wires the store, the toolbars, the panels and the renderer; routes the face's own buttons through the layout |
| store.js | the worn document, undo/redo history, `layout.json` (via `bridge.layout`), profiles |
| render.js | Hi-Fi Rack = the page as it was (only the docks are the layout's); any other preset = absolute boxes from `place()` |
| panels.js | the panel component contract and registry (`registerPanel(id, factory)`), built-in panels |
| toolbar.js | DOM toolbars: words (`labelKeyOf`), lit state, press / right-click as commands |
| commands.js | `layout.*` commands |
| icons.js | button icons (font glyphs) |

- Panel contract (B21 uses it): `{mount(host, rect), resize(rect), dispose()}`. Register with
  `registerPanel('nowplaying-big', () => component)` and name the panel in a preset.
- Face parts (`transport`, `art`, `nowplaying`, `eq`, `meters`, `spectrum`, `waveform`) come from
  `face.part(name, host)` (face/views.js): one face drawn off screen, each part copied after every frame.
- The face's own buttons are layout buttons with a `slot`: docked in the `face` toolbar they are drawn in their
  slot; moved elsewhere they become DOM buttons and the slot stays empty. The chin's LOAD/SAVE/FLAT are the `chin` toolbar.
- Words: a face button keeps its `face:btn.*` key (renaming it renames the canvas word too); other buttons use
  `layout:btn.<id>` (empty until renamed, so they show their command's label).
- Commands: `layout.edit` (Ctrl+Shift+L, the wrench), `layout.preset id`, `layout.preset-<id>` (palette),
  `layout.press id`, `layout.alt {id,x,y}`, `layout.move {id,bar,index}`, `layout.hide id`, `layout.add {cmd,bar,index}`,
  `layout.set {id,patch}`, `layout.relabel {id,name}`, `layout.reset-button id`, `layout.reset-all`, `layout.undo`,
  `layout.redo`, `layout.resize {path,i,share}`, `layout.tab {path,i}`, `layout.profile-save|apply|delete name`, `layout.queue-play i`.
- Test hook: `await __stack.layout` gives `{store, face, view, ...}`; `face.buttons()` lists the face buttons drawn last frame.
