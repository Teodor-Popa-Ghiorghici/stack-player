# Themes (B18)

A theme is data: `theme.json` (+ pictures) validated by `src/shared/theme/schema.js`.
No scripts, no addresses, no unknown fields; colours, numbers, words from fixed lists,
font names, and `images/<name>.png|jpg|webp` packed beside it.

| File | What |
| --- | --- |
| `src/shared/theme/tokens.js` | 67 tokens (32 face inks, 27 page colours, 3 fonts, 5 sizes); defaults = Holytron Rack. Surfaces, patterns, blends, album modes |
| `src/shared/theme/schema.js` | strict validation; errors `{code, path, params}` worded by `theme:error.<code>` |
| `src/shared/theme/pack.js`, `zip.js` | `.stacktheme` = zip of theme.json + images/; limits (8 MB file, 64 KB json, 2 MB picture, 16 pictures) checked before inflating; deterministic stored zips |
| `src/shared/theme/resolve.js` | tokens -> face inks, CSS custom properties (`--ui-text-dim`), canonical theme.json |
| `src/shared/theme/generate.js` | seeded tiles: brushed, wood, paper, felt, carbon, grain, crt |
| `src/shared/theme/contrast.js` | text/background pairs, warnings below 4.5:1 |
| `apply.js` | one `<style>` rewrite + `<html>` classes + `face.look()`; ~20-35 ms |
| `catalog.js` | starters from `themes/` + the user's from `<userData>/themes/` |
| `editor*.js` | `dialog.theme` (Ctrl+Shift+T): live preview, contrast, undo/redo, duplicate, import, export, delete |
| `electron/ipc/theme.js` | list/install/save/remove/export/import; every file is unpacked and validated in main |

theme.json:

```json
{ "format": "stacktheme/1", "id": "my-theme", "name": "My theme",
  "albumColour": "off | accents | full | blurred",
  "tokens": { "face.amber": "#ff8800", "ui.bg": "#101010", "size.text": 18 },
  "textures": { "metal": { "kind": "pattern", "pattern": "wood", "seed": 7, "tint": "#6b4426", "opacity": 0.5, "blend": "overlay" },
                "panel": { "kind": "image", "src": "images/felt.png", "scale": 2 } } }
```

Surfaces: `window`, `chrome` (tab strip, chin, library bars), `panel` (library side,
menus, dialogs) on the page; `metal` and `glass` on the face's canvas. Kinds: `color`,
`gradient` (`angle`, `stops: [["#rrggbb[aa]", 0..1]]`), `pattern`, `image`.

Album colour (the label's palette on the face): the theme's `albumColour`, unless the
user's `theme.albumColour` setting says otherwise. `blurred` lays the cover, blurred,
behind the window.

Routing: other areas' CSS reads tokens as `var(--token, old literal)`, so a page without
a theme looks as before. The face reads its inks from `F.P` (`face.look()` sets the base,
the album palette is laid over it), its font and text scale from `F.font`, `F.FS`, and
calls `F.texture(surface, rect)` for the metal and the glass.

Commands: `dialog.theme`, `theme.next`, `theme.import`, `theme.export`; hidden
`theme.set <id>`, `theme.edit {path, value}`, `theme.undo|redo|duplicate|delete|close`,
`theme.install-files <File[]>`, `theme.install-paths <string[]>` (drop, Open with).
