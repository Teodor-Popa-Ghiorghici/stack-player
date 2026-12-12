# Now playing (B21)

`mountNowPlaying(...)` from app.js. Pure parts: `src/shared/nowplaying/` (disc choice, spin,
tonearm, reels, format badge, mini state). Words: `locales/<lang>/nowplaying.json`.
Settings: `nowplaying.*` (`src/shared/settings/schema/nowplaying.js`).

| File | What |
| --- | --- |
| index.js | layout panel `now-playing`, Theater, the `nowplaying.*` commands, test hook |
| card.js | the card: art on its disc, title, artist, album, format badge, lyrics beside/under (the `lyrics` panel inside), queue drawer (the `queue` panel) |
| disc.js | draws CD (24-step turn, art printed on it), vinyl + tonearm, cassette + reels, none |
| theater.js | full-window overlay: a visual behind, a card in front; full screen unless `nowplaying.theaterFullscreen` is off; Escape leaves |
| art.js | the playing track's picture: library cover (512 px), else the rack's disc label, else made-up art; `url()` = 160 px PNG for the mini |

- Disc: `nowplaying.disc` = `theme` (default: the worn theme's optional `disc` field, else CD) or
  `cd | vinyl | cassette | none`. Turntable Lounge wears vinyl, Cassette Deck the reels.
- Frames: the disc turns only while on screen, the window shown and music playing; reduced
  motion holds it still and moves the tonearm/reels once a second.
- Commands: `nowplaying.show` (wears the Now Playing preset), `nowplaying.theater` (Ctrl+Shift+F),
  `nowplaying.theater-leave`, `nowplaying.queue`, `nowplaying.disc-next`, `nowplaying.disc <id>`,
  `nowplaying.disc-<id>`, `nowplaying.lyrics-place` (auto, beside, under, off).
- Test hook: `__stack.nowplaying()` = `{theater, queueOpen, cards: [{disc, frames, spinning}], visuals: [...], mini, themeDisc}`.
