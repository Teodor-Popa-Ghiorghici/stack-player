# Keys and the command palette (B11)

`src/renderer/keys/` and `src/renderer/palette/`, mounted from `app.js` after boot. Logic is
in `src/shared/commands/`.

- **Dispatch** (`keys/index.js`): one `keydown` on the document. The physical chord is looked
  up in the keymap; the command runs if `commands.active(id)` (registered, enabled, its
  `when` holds). Plain keys are left to text fields; Ctrl/Alt/Meta chords work everywhere.
- **Scope**: the face's commands carry `when: face in front and not searching`, so the
  legacy library tab keeps its own keys. Global hotkeys and the palette ignore `when`.
- **keys.json** (`<userData>/keys.json`, `electron/ipc/keys.js`, preload `stack.keys`):
  `{version: 1, keys: {id: [chord]}, global: {id: [chord]}}`, only the user's changes.
- **Settings > Keys** (`keys/editor.js`, Ctrl+, or the palette): Change (records the next
  key, Esc cancels), Clear, Reset (one), Reset all keys, Global column, conflict warnings.
  It is an overlay until a settings screen exists; `editor.root` can be moved into one.
- **Global hotkeys**: setting `keys.global` (off). When on, main holds the media keys (or
  the user's global chords) through `globalShortcut`; ones the system refuses show "(taken)".
- **Palette** (`palette/`, Ctrl+K): commands (not `hidden`), boolean settings that have a
  label at `commands:setting.<area>.<key>`, and the library's albums, artists and tracks
  (`library.search`). Empty query: recent picks first (`palette.recent`). Choosing runs the
  item's command (`player.play-album|play-artist|play-track`, `palette.toggle-setting` ...).
- **Rule**: `check:rules` makes the handler rule an error in `face/`, `keys/`, `palette/`.
  A handler that only moves focus or hover is marked with a `ui-only` comment above it.
