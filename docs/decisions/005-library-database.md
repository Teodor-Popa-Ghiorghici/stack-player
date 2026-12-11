# 005 · Library database: node:sqlite in a utility process

Date: 2026-12-11 · Prompt: B05

- **node:sqlite** (built into Electron 44's Node 24, SQLite 3.54 with FTS5) is used; the
  better-sqlite3 fallback was not needed. No native module to rebuild per Electron version
  or per OS, nothing to sign. It still prints an "experimental" warning to stderr; harmless.
- It runs in an **Electron utility process** (`src/main/library/utility.js`), started on
  the first library call. Scans and queries never run on the main or renderer thread.
  Measured on CI with 20,000 generated files: scan ≈ 5 s Linux / 18 s Windows, main-thread
  event-loop delay max ≈ 15 ms, search p95 ≈ 20–33 ms through IPC.
- Tag reading uses a **worker_threads pool** inside that process (works from the asar in the
  packaged app; falls back to in-thread reading if workers cannot start).
- **Search**: one FTS5 table with the `trigram` tokenizer over text folded in JS
  (`src/shared/library-model/fold.js`): accents, widths and case removed, katakana mapped to
  hiragana, Hangul kept whole. Substring search works for any script; words shorter than 3
  characters fall back to LIKE. Track rows use rowid = track id, albums/artists negative rowids.
- **Identity**: a track keeps its integer id when its file moves (same size + duration + core
  tags found elsewhere in one scan), so plays and ratings follow it.
- Files: `<userData>/library.db` (WAL), `<userData>/covers/<sha1>.<ext>` originals,
  `<userData>/covers/thumbs/<sha1>-<128|512>.jpg` made on demand with nativeImage in main.
