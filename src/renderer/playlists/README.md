# src/renderer/playlists/ (B16)

Playlists, smart playlists, ratings in half stars, shuffle modes, the sleep timer and
"stop after current", on the library screen. The listening log and the year in review are
in `src/renderer/stats/`. Data lives in library.db (migration 3); the service side is
`src/main/library/playlists/`, the pure logic `src/shared/smart-rules/` and `src/shared/playlists/`.

| File | Role |
| --- | --- |
| index.js | `mountPlaylists`: the shared context `P`, wiring, `attach()` once the library screen exists |
| api.js | the service's playlist methods over the library bridge; `null` with the fixture library |
| places.js | places `playlist:<id>`, `smart:<id>`, `plfolder:<id>`, `history` (B10's `EXTRA_PLACES`) |
| side.js | sidebar: PINNED on top, PLAYLISTS (history, folders, lists, smart lists) below (`EXTRA_SIDE`) |
| commands.js | make, rename, move, delete, add/remove/reorder items, save queue, .m3u8 import/export, pins |
| commands_play.js | ratings (`Alt+0..5`, `Alt+=`/`Alt+-` halves), shuffle modes, sleep timer, stop after; row menu entries |
| builder.js | the smart playlist rule builder (live count while editing) |
| transport.js | shuffle as a queue order (wraps `engine.queue.set`), the timers' tick (only while one is set) |
| bar.js | heart, stars, shuffle and sleep beside the now-playing strip |

- B10 extension points (additive, in `src/renderer/library/`): `EXTRA_PLACES`, `EXTRA_DROPS`,
  `MENU_EXTRA` (places.js), `EXTRA_SIDE` (side.js); a place may have `actions`, `columns`, `render`.
- Every action is a `playlists.*` command; words in `locales/*/playlists.json`.
- Settings (`schema/playlists.js`): `shuffle`, `sleepFade`, `resumeMinutes`, `log`, `pinned`, `collapsed`.
- Commands take arguments instead of asking (specs, palette): `playlists.new {name, trackIds}`,
  `playlists.new-smart {name, rules}`, `playlists.import {file}`, `playlists.export {id, file}`.
