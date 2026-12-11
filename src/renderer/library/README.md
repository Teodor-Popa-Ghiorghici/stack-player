# src/renderer/library/ (B10)

The LIBRARY tab: sources down the side, a paged and virtualized main area, search while
typing, multi-select, drag to queue, edits with undo. Also the tab strip that holds the
face and the library (`stack.js`), the face's shelf loader and hand imports.

| File | Role |
| --- | --- |
| index.js | `mountLibrary`: layout, mouse wiring, the `L` object the commands use |
| places.js | every place by id: `albums`, `album:<id>`, `artist:<id>`, `genre:<x>`, `year:<n>`, `composer:<x>`, `label:<x>`, `folder:<path>`, `tracks`, `favourites`, `recent`, `played`, `queue`, `search:<text>` |
| view.js | one place: pager + virtual list/grid, head, column head, selection, keyboard row, back history |
| virtual.js | virtualized list or grid (only visible cells exist; cells are reused) |
| cells.js | row and tile drawing, track columns (`COLUMNS`) |
| side.js, bars.js | sidebar; top bar, picked bar, undo note, scan progress, now playing |
| dialogs.js, menu.js | the one small form (edit info, album, label, move); pop-up menus |
| commands.js, commands_edit.js | every `library.*` command (navigation and play; edits, moves, undo) |
| resolve.js, thumbs.js | rows to tracks (5,000 cap); lazy cover thumbnails |
| stack.js, imports.js, shelf_source.js | tabs + face + library; files imported by hand; the face's shelf |

Pure logic lives in `src/shared/library-view/` (window math, selection ranges, pager,
disc grouping, move plans, undo) with tests. The write side is `src/main/library/edits.js`.

- Settings (`schema/library.js`): `place`, `sort`, `desc`, `columns`, `firstRun`, plus B05's `source`, `watch`.
- Keys are scoped (`CommandSpec.scope = 'library'`): the same key on the face is no conflict.
- The fixture library (`library.source = 'fake'`) is read-only: edits say so.
- e2e perf hook: `document.querySelector('.lb').stackLibrary` (no globals).
