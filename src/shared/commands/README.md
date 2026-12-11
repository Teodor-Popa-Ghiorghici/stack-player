# src/shared/commands/ (B11)

Pure logic behind keys and the command palette. No DOM, no Node; tests beside each file.

| File        | Gives                                                                                                                                                             |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| chord.js    | `chordOf(ev)` (physical key, `ev.code`: Digit1 and Numpad1 are both "1"), `normalizeChord("ctrl+k")`, `chordToAccelerator()` for globalShortcut, `isPlainChord()` |
| keymap.js   | `buildKeymap(commands, overrides)` -> byId, byChord, conflicts, custom; `match(km, chord, active)`; `conflictsOf`, `holdersOf`                                    |
| keysfile.js | keys.json shape `{version, keys, global}`, `parseKeysFile` (drops bad entries, migrates v0), `bind`, `resetOne`, `DEFAULT_GLOBAL` (media keys), `globalList`      |
| fuzzy.js    | `score(query, text)`, `rank(items, query, {recent, limit})`, `pushRecent`                                                                                         |

Chord format: modifiers in the order `Ctrl+Alt+Shift+Meta`, then one key name: `A`-`Z`,
`0`-`9`, `F1`-`F24`, `Space`, `Tab`, `Enter`, `Escape`, `ArrowLeft` ..., punctuation as the
character (`/`, `,`), `MediaPlayPause`, `MediaTrackNext`, `MediaTrackPrevious`, `MediaStop`.
Only what the user changed is stored, so a later default reaches everyone who kept it.
