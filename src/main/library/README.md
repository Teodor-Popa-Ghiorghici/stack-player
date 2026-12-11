# src/main/library/ (B05)

The library service: `library.db` (node:sqlite, see docs/decisions/005), scanner, watcher,
covers. Runs in an Electron utility process; the renderer reaches it via
`window.stack.library` (`call(method, ...args)`, `cover(id, size)`, `on(fn)`), and
`createIpcLibrary` / `selectLibrary` in src/shared/library-model/client.js give the
`Library` contract on top.

| File | Role |
| --- | --- |
| schema.js, db.js | migrations (PRAGMA user_version), open, `tx` |
| write.js, queries.js | writes (upsert, move, remove, aggregates) and contract reads |
| walk.js, scanner.js | list files, plan (size+mtime skip), read in pool, batch write, pair moves |
| pool.js, scan-worker.js, read-file.js | worker_threads tag reading, cover storage by hash |
| watch.js | debounced recursive fs.watch → rescan of that root |
| service.js, utility.js, methods.js | service API, utility-process entry, allowed methods |
| host.js | main side: process lifecycle, thumbnails (nativeImage), scan lag measurement |
| testlib.js | writes a generated library: `node src/main/library/testlib.js <dir> <n>` |

Service methods: roots, addRoot, removeRoot, scan, stopScan, watch, tracks, albums, artists,
folders, track, search, rate, played, stats (+ coverFile, main only).
Events: `scan {done, total, phase}`, `changed {added, removed, updated}`.

B16 adds `playlists/` (migration 3: playlists, playlist_items, resume, plays_at): playlists and
folders, smart playlists evaluated on every read (src/shared/smart-rules), .m3u8 import/export,
the listening log (`logPlay`), history, year in review, ratings in halves (`setRating`), resume
points. Method names in `playlists/methods.js`; `METHODS` includes them.
