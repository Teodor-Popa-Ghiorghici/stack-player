# Layout model (B19)

Pure: the layout document (splits, tabs, panels, toolbars, buttons), where every panel
lands for a given window, the edits edit mode makes, undo/redo, presets and profiles.
The renderer side is `src/renderer/layout/` (panels, toolbars) and `src/renderer/editmode/`.

| File | What |
| --- | --- |
| doc.js | the document's types, `normalize` (adds the face's buttons and docks), `validate`, lookups |
| slots.js | the face's own buttons (slot -> command), their static words, the chin's buttons |
| place.js | `place(doc, rect)`: panels, toolbars, tab strips and draggable gutters as rectangles |
| edits.js | move, hide, add, set, resize, show tab, reset one button; `pressOf` (sequence or command) |
| history.js | undo/redo (capped at 100) |
| presets.js | the eight presets (Hi-Fi Rack, Minimal, Lyrics First, Library Manager, Turntable, Cassette Deck, Pocket, Big Screen) |
| file.js | `layout.json`: worn preset, the user's version of each preset, profiles (theme + layout + keys) |

A document: `{v: 1, id, root, bars: {id: {items, dock?}}, buttons: {id: {cmd, alt?, seq?, slot?, label?, shape?, fill?, texture?, icon?, w?}}}`;
`root` nodes are `{k: 'split', dir, sizes, kids}`, `{k: 'tabs', active, kids}`, `{k: 'panel', panel}`, `{k: 'toolbar', bar}`.
A button on no bar is in the tray. Reading a file never throws: a part that fails validation is dropped (logged).
