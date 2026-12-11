# src/shared/library-model/ (B05)

Pure library logic shared by the service (src/main/library/) and the renderer.

| File | Gives |
| --- | --- |
| fold.js | `fold` (accents, widths, case, katakana→hiragana), `queryWords`, `sortKey` |
| paths.js | forward-slash paths on every OS: `folderOf`, `isUnder`, `folderChain` ... |
| record.js | `toRecord(file, tags, tech)`: the stored row, album/artist keys, fingerprint |
| moves.js | `planScan` (size+mtime skip), `matchMoves` (moved files keep their id) |
| client.js | `createIpcLibrary(window.stack.library)`, `selectLibrary({source, bridge, fakeData})` |
