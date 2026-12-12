# Lyrics tools (B15)

"Get lyrics with an AI", import of a folder of `.lrc` files, and the tap-to-sync editor, in one
modal window (`frame.js`). Every control runs a `lyricstools.*` command; views redraw from state.

| File | Does |
| --- | --- |
| index.js | mount: state, frame, preview strip, library right-click entry, OS-opened `.lrc` (shell `lyrics` event), test hook |
| api.js | bridge type, `songsFor` (given tracks, else picked rows, else the library; only songs without synced lyrics) |
| ai.js, review.js | batch, mode (lyrics / where to find), Copy prompt, Paste reply, review rows, Save bar |
| importer.js | folder scan results, matches and Save |
| tap.js, commands_tap.js | tap editor and its keys (Space/Enter tap, Backspace undo, Up/Down choose, Left/Right nudge 0.05 s, Shift 0.01 s, click = tap again from a line) |
| preview.js | three-line strip on the audio clock (B06 `pickLine`), frames only while playing |

Pure logic: `src/shared/lyrics-tools/` (songs, review categories and problem keys, save targets,
import matcher, tap model). Main: `src/main/lyrics-tools/` (save, scan, synced check) through
`electron/ipc/lyricstools.js`. Settings: `lyricstools.saveTo` (`music` | `store`), `.mode`, `.tapWords`.

Rules kept here:
- The AI reply and imported files are untrusted: B06 parses them, text goes to `textContent` only,
  sources are shown as text (no links: the app stays offline).
- Main re-parses and re-writes every LRC it saves, beside an audio file or as
  `<userData>/lyrics/Artist - Title.lrc`; a read-only music folder falls back to the store; a
  replaced `.lrc` is kept once as `.lrc.bak`. Main reads an imported `.lrc` only if a scan listed it.
- Preview and tap-to-sync play the song by replacing the queue with it.

Test: `node --test "src/shared/lyrics-tools/*.test.js" "src/main/lyrics-tools/*.test.js"`,
`xvfb-run -a node --test tests/e2e/lyricstools.e2e.mjs` (`LT_SHOTS=<dir>` saves screenshots).
