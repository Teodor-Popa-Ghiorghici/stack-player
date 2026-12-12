# Mini player (B21)

A second, frameless window (`electron/mini.js`) in sizes S (one row), M (+ position bar and lyric
line), L (+ art and the next line); always on top unless unpinned. It plays nothing.

| File | What |
| --- | --- |
| link.js | main window side: `mini.*` commands, pushes state (`miniState`, shared) on changes and while playing (lyric line at once, clock every 2 s), runs an allow-list of commands the mini asks for |
| mini.html, mini.js | the mini page: its own command registry that forwards over IPC, i18n, the theme's CSS variables from the state |
| view.js | the elements; every button runs a command |

- IPC: `stack:mini:open|close|set|push|ready|command|show-main`; main checks that only the opener
  drives the window and only the mini sends commands. Art goes as a 160 px PNG data URL, once per picture.
- Commands: `mini.toggle` (Ctrl+Shift+M), `mini.size-s|m|l`, `mini.on-top`, `mini.lyrics`, `mini.main`.
- Settings: `nowplaying.miniSize`, `nowplaying.miniOnTop`, `nowplaying.miniLyrics`.
- Test hook in the mini window: `__mini()` = `{title, line, size, playing}`.
