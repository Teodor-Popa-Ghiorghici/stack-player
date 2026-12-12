# src/main/lyrics/ (B13)

Node side of the lyrics panel. Reads lyrics for one track and saves its offset; parsing is
the renderer's (src/shared/lyrics).

| File | Does |
| --- | --- |
| find.js | `findLyrics(track, {storeDir})`: embedded synced (SYLT, or LRC inside a lyrics tag), sidecar .lrc (same name, else `[ar:]`/`[ti:]`/`[length:]` match in the folder), the store `<userData>/lyrics/Artist - Title.lrc`, embedded plain |
| offset.js | `withOffset(text, ms)` (only the `[offset:]` line changes), `saveOffset()`: into the .lrc, or `offsets.json` in the store for lyrics inside an audio file |

IPC: `electron/ipc/lyrics.js` (`stack:lyrics:find`, `stack:lyrics:offset`). Main only writes
an `.lrc` that a find returned in this run, or the store.
