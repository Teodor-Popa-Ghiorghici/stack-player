# src/shared/lyrics/

Pure lyrics core (B06): no DOM, no Node APIs. Import from `index.js`.

| File                     | Does                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| time.js                  | timestamps in whole ms: `parseStamp`, `formatStamp`, `parseDuration`, `formatDuration`                    |
| text.js                  | cleaning (control chars), limits (`MAX_LINES` 10,000, `MAX_LINE_CHARS` 1,000, 50 problems)                |
| lrc.js                   | `parseLrc`, `parseLrcDetailed` (doc + problems), `parsePlain` (never interprets brackets)                 |
| lrc-write.js             | `writeLrc` (enhanced when words exist), `writeSimpleLrc`                                                  |
| sylt.js                  | `parseSylt(frameBody, {framesPerSecond?})`: ID3 SYLT, all 4 encodings                                     |
| picker.js                | `pickLine(doc, pos, offset?, {ahead, length})`: active line, word progress, gaps, next lines, `changesAt` |
| match.js                 | `createLrcIndex(candidates, {lyricsDirs})`, `matchLrc`, `normalize`                                       |
| prompt.js                | `buildPrompts(songs, {mode: 'lyrics' \| 'sources'})`: LYRICPACK v1, batches of 20                         |
| reply.js, reply-check.js | `parseReply(text, manifest)`: per-song status, problems, counts                                           |

## Formats

- LRC `[mm:ss.xx]` with 1-3 digit fractions, `[m:ss]`, `[mm:ss:xx]`, several stamps per line.
- Enhanced `<mm:ss.xx>` word tags; a closing tag with no text is the line's `end`.
- Tags `[ar:] [ti:] [al:] [la:] [length:] [offset:] [source:]`; others kept in `meta.other`.
- Own extensions: `[tr:text]` after a line is its translation; `v1: ` / `v2: ` prefix is the singer.
- Offset sign is the LRC one: positive shows lyrics sooner. The picker's user offset uses the
  same sign, so one slider value can be saved straight into `[offset:]`.

## Guarantees

- Parsers never throw; problems are returned. Inputs are scanned linearly (no backtracking
  patterns) and capped, see `hostile.test.js`.
- `parseLrc(writeLrc(doc))` equals `doc` for anything `parseLrc` produced (`testdata/*.lrc`).
- Nothing from an AI reply is evaluated; sources are kept only as plain http(s) strings.

Test: `node --test src/shared/lyrics/*.test.js`
