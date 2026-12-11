# Languages and personal labels (B14)

`mountLabels({commands, settings, i18n, bridge, ready})` from app.js.

| File | What |
| --- | --- |
| index.js | commands `labels.*`, `<html lang dir>`, right-click capture, relabel after each change |
| tracker.js | notes every word `t()` hands out; swaps the screen's text nodes and title/aria-label/placeholder in place; finds the key under a right-click |
| store.js | labels.json (through `bridge.labels`), rename/reset/reset all |
| view.js | the right-click menu, the rename field, the language picker |
| check.js | test only: `__stack.checkWords()` (clipped, untranslated, squeezed words) |
| labels.css | the menus; font fallbacks for every script; RTL tweaks |

- Commands: `labels.language` (picker), `labels.lang-<code>` (palette), `labels.set-language`,
  `labels.menu {key, x, y}`, `labels.rename {key}`, `labels.set {key, name}`, `labels.reset key`,
  `labels.reset-all`, `labels.close`.
- An area gets rename and live relabel for free if its words come from `t()`. An element can also
  name its key with `data-label-key` (the chin buttons do). Rows and tiles (`[data-i]`) are the
  user's data and never relabelled.
- The face handles its own right-click (`face/gestures.js rename`) from the labels it drew.
- Settings: `labels.pseudo` (list en-XA and ar-XB in the picker; always listed in test mode).
  The language is `app.lang`.
