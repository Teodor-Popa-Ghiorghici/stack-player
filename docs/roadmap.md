# The Stack: roadmap to a standalone music player

Dec 10, 2026 · @Teo

The Stack can become a standalone, offline Windows and Linux player whose identity is total customization, synced lyrics and an honest audiophile signal path. Its current hi-fi rack look stays as one theme among many. The work splits into eight phases, and each phase has a ready-to-paste prompt for its own thread.

## Where The Stack stands today

The Stack (`apps/hifi/`, about 3,600 lines plus Node checks) is already a serious player with a strong personality, but it is built like a toy inside an OS: one fixed canvas face, English strings baked into code, audio copied into the browser's storage and decoded whole.

**What it does well (keep all of this)**

- A canvas hi-fi rack drawn pixel-true at any size: CD transport with a spinning, stepped disc that wears the album art, a green LCD with seven-segment time, an amplifier and a spectrum analyser.
- A real signal chain in Web Audio: trim, 8-band graphic EQ, bass boost, loudness compensation tied to volume, mid/side stereo width, balance, speed, five synthetic reverb rooms, surface noise (crackle, hiss), mono, and an A/B button that bypasses the EQ while held.
- Honest meters: spring-damped VU needles with peak hold, a phase correlation meter, mirrored or floor spectrum, an oscilloscope, and a waveform scrubber that has a shape before the song is played.
- The face takes its colours from the album art and fades between discs.
- A DOM library tab: list, grid and album views, sources (your discs, favourites, recently added, most played, up next, folders), multi-select, play next, queue, move to folder, batch labels, edit info, autosort into genre folders, and an album editor.
- Tag reading for ID3 v1 and v2.2 to v2.4, FLAC, Ogg Vorbis and Opus, MP4/M4A and WAV, including embedded covers; folder imports find their cover images.
- Search that handles accents and Japanese or Korean input, EQ presets on 1 to 9, per-track saved EQ, keyboard control, a minimised mini-player in three sizes, and media keys.
- Reliability fixes already made: a 500 ms transport timer so music keeps going in a hidden window, a 90 s preload, and a 300 MB decoded-audio budget.

**What holds it back**

| Area | Finding in the code | Effect |
| --- | --- | --- |
| Playback engine | Every song is fully decoded into a float buffer with `decodeAudioData` (about 85 MB for a 4-minute song) before it can play | Slow starts on long or hi-res files, high memory |
| Gapless | Track changes always cross-fade for 1.6 s (`keep.js`); there is no true gapless mode and no way to turn the fade off | Live albums and DJ mixes get blurred joins |
| Bit-perfect | Web Audio resamples everything to the system rate (the LCD shows the context rate, not the file's) and plays in shared mode | No exclusive or bit-perfect output, no device choice |
| Loudness | No ReplayGain reading or scanning, no limiter; EQ and trim can push past 0 dBFS | Volume jumps between albums, possible clipping |
| Library storage | Files are copied into the app's vault; records live in `localStorage` (the code already warns "THE SHELF IS FULL") | Duplicates the user's music, caps library size, no folder watching |
| Import | Each file is fully decoded on import just to get its duration and waveform | Importing thousands of files is slow |
| Layout | Every control is a hard-coded rectangle in `draw()` (for example the play button at 160, 80) | Buttons cannot be moved, resized or relabelled without a refactor |
| Text | About 270 English strings are inline in code ("PRESSING", "EQ SAVED WITH") | No localization or custom labels |
| Accessibility | The player face is one canvas, so screen readers see nothing; buttons are 14 px tall in a 480 px room | Hard for keyboard-only and low-vision users |
| Idle cost | `draw()` and `applyAll()` run every animation frame even when paused | Battery and CPU use while idle |
| Missing features | No lyrics, playlists files, smart playlists, ratings beyond a heart, sleep timer, output device picker, disc numbers or composer tags | Gaps every competitor fills |
| OS coupling | Depends on the TempleOS kernel: window manager, sound, vault, studio, trophies, buffs, mixer | Must be cut loose to stand alone |

The project already ships with Electron 44 and electron-builder targets for Windows and Linux, so the standalone app can reuse that toolchain.

## What the leaders do best and worst

No single player combines strong defaults, deep customization, synced lyrics and a bit-perfect path; that combination is The Stack's opening. The streaming apps win on polish and lyrics, the audiophile players win on sound and control, and almost all of them punish customization with complexity.

| Player | Best idea to borrow | Common complaint to avoid |
| --- | --- | --- |
| [Spotify](https://www.techradar.com/computing/software/spotify-for-windows-11s-annoying-new-update-shoves-one-of-the-apps-most-important-features-to-the-side) | Clean now-playing screen, synced lyrics, and (2025) a Windows [Exclusive Mode](https://community.spotify.com/t5/Community-Blog/Desktop-Exclusive-Mode-now-available/bc-p/7381114) for bit-perfect output | Redesigns that move the queue into a cramped column and hide song length and album; exclusive mode that locks other apps out and has no quick toggle |
| [Apple Music](https://9to5mac.com/2025/09/24/heres-everything-new-for-apple-music-in-ios-26/) | Word-by-word lyrics, lyric translation and pronunciation, AutoMix transitions, pinned favourites, playlist folders | Little control over sound or layout |
| [YouTube Music](https://www.androidauthority.com/google-fan-wont-use-youtube-music-until-these-things-change-3640461/) | Split now-playing view with lyrics beside the art | Forced dark theme, no real desktop app, cluttered home, features hidden in subpages |
| [foobar2000](https://yuo.be/columns-ui) | Panels you can arrange freely (Columns UI, Spider Monkey Panel scripts), title formatting, ReplayGain, WASAPI output, community themes | Beautiful setups take hours and plugin hunting; the default look is bare |
| [MusicBee](https://www.getmusicbee.com) | Skins, Theater Mode, Auto DJ, WASAPI and ASIO, strong tag editor, configurable panels | Dense settings, Windows only |
| Poweramp (Android) | Waveform seekbar, a powerful EQ, user skins, lyrics, gapless and crossfade | Settings maze |
| [Plexamp](https://forums.plex.tv/t/how-to-plexamp-4-6-1-settings/724870) | Loudness leveling, Sweet Fades that read the actual end and start of tracks, album-art colours on the background and controls, side-by-side queue, codec badges, quick skip times | Users ask for fades to switch off when an album plays in order |
| [Strawberry](https://flathub.org/apps/org.strawberrymusicplayer.strawberry) | Cross-platform collection manager, smart playlists, lyrics, scrobbling, EQ | Dated look, little visual customization |
| [SONE](https://github.com/mcklatz/sone) (Linux TIDAL client) | Signal Path Transparency: shows every conversion between file and DAC; exclusive ALSA and bit-perfect modes; smart DAC format matching | Streaming-only, Linux-only |
| [Winamp](https://multimedia.cx/eggs/winamp-and-the-march-of-gui/) and [Webamp](https://docs.webamp.org/docs/features/skins/) | Skins made a player feel personal and built a community | Bitmap skins froze the layout (no new buttons) and did not scale to new screen sizes |

**The lessons in one line each**

- Customization must be layered on a default that is already excellent, because [most people never customize](https://www.nngroup.com/articles/customization/).
- Skins should be data (tokens, textures, layouts) on top of a scalable layout engine, not frozen bitmaps.
- Never move the queue, song length or album name out of reach; let the user decide what stays visible.
- Audiophile features earn trust only if the app shows the real signal path.

## Design principles

Every feature below is checked against these eight rules.

1. **Offline, always.** No account, no telemetry, no network call unless the user starts one by hand. The app works on a machine that has never been online.
2. **Great before it is customized.** First launch: point at a music folder, press play. Customization is a layer people discover, never a setup wizard.
3. **Everything is a command.** Every button, key, menu item and gesture calls a named command, so any of them can be moved, relabelled, rebound or put on another button.
4. **Looks are data, not code.** Themes, textures, layouts and labels are files a user can make, share and reset, and a theme can never run code.
5. **Instant or honest.** An action answers within 100 ms; if it cannot, it shows progress at once.
6. **Show the signal path.** The app always says what happens to the sound between file and speaker.
7. **Never lose the user's things.** Music stays where it is on disk; library data, themes and settings are plain files that can be backed up; destructive actions can be undone.
8. **Keep the soul.** The Holytron hi-fi rack, the spinning disc and the needles stay as the flagship theme.

## Feature list by priority

The list holds 109 features in ten areas. P0 is needed for the first standalone release, P1 is the signature that sets the app apart (customization, lyrics, sound), P2 adds depth, and P3 is delight.

### 1. Standalone foundation

| Feature | Priority | Detail |
| --- | --- | --- |
| Standalone Electron app with only the player | P0 | New app folder; kernel dependencies (window manager, vault, studio, trophies, buffs, mixer) replaced by small local modules |
| Windows and Linux installers | P0 | NSIS installer and portable .exe; AppImage, .deb and Flatpak |
| Portable mode | P1 | Settings, library and themes stored next to the app when a `portable` file exists, so it runs from a USB stick |
| Open-with and drag onto the icon | P0 | File associations for audio files, folders and `.m3u8`, `.lrc` and theme files; command-line arguments to play or enqueue |
| Single instance | P0 | Opening a second file sends it to the running window instead of starting a second player |
| OS media controls | P0 | Windows media overlay and Linux MPRIS through the Media Session API: title, art, play, pause, next, previous, seek |
| Tray icon, global hotkeys, taskbar buttons | P1 | Play, pause and skip from anywhere; optional close-to-tray |
| Settings as plain JSON files | P0 | Human-readable, backup-friendly, with versioned migrations |
| First-run flow in one screen | P0 | "Where is your music?" plus the option to start empty; nothing else asked |
| Crash-safe state | P0 | Queue, position, volume and view restored exactly after a crash or restart |
| Keep the game discs as an easter egg | P3 | The TempleOS game scores as a hidden bundled folder, a nod to the gift's origin |

### 2. Library and files

| Feature | Priority | Detail |
| --- | --- | --- |
| Index music in place | P0 | Watch chosen folders; never copy audio into app storage |
| Database library | P0 | SQLite (or similar) instead of `localStorage`; 100,000 tracks without slowing down |
| Background scanner in a worker | P0 | Reads tags and covers without decoding audio; duration from headers; waveforms computed lazily |
| Live folder watching | P1 | New, moved and deleted files picked up while the app runs |
| Full tag model | P0 | Album artist, disc number, composer, conductor, BPM, key, mood, comment, label, ISRC, compilation flag, sort names, ReplayGain, lyrics |
| Views: albums, artists, genres, years, folders, composers | P0 | Album page grouped by disc, with the album's total length and format |
| Playlists | P0 | Create, reorder, folders of playlists, import and export `.m3u8` |
| Smart playlists | P1 | Rule builder (genre is, rating at least, not played in 90 days, added this month), live-updating |
| Ratings | P1 | Half stars or 1 to 5, alongside the existing heart |
| Pinned favourites | P2 | Pin albums, artists or playlists to the top, as Apple Music added in 2025 |
| Batch tag editor | P1 | Edit many files at once, with preview and undo; writes real tags into files only when asked |
| Cover art manager | P1 | Pick from folder images or embedded art; find albums without covers |
| Duplicate finder | P2 | Same song in two formats or two folders, with a keep-best suggestion |
| CUE sheets and multi-track files | P2 | Treat one big FLAC plus `.cue` as an album |
| Local listening history | P1 | Every play logged locally; exportable as a ListenBrainz-style file for users who want to upload it themselves |
| Local year-in-review | P3 | Top artists, albums, hours listened, streaks, a "Wrapped" made offline |
| On this day | P3 | Albums first played a year ago today |

### 3. Playback and flow

| Feature | Priority | Detail |
| --- | --- | --- |
| Streaming decode | P0 | Play starts after the first chunk is decoded, not after the whole file |
| True gapless | P0 | Sample-accurate joins, honouring MP3 and AAC encoder delay and padding |
| Crossfade as a setting | P0 | Off, fixed (0.5 to 12 s), or smart; automatically off when an album plays in order |
| Smart transitions | P2 | Detect silence and fade-outs at the end and start of tracks before deciding how to blend, like Plexamp Sweet Fades |
| Queue always reachable | P0 | Docked, floating or hidden, by choice; shows length, album and total time remaining |
| Play next, add to queue, history | P0 | Already partly there; add history and "save queue as playlist" |
| Shuffle modes | P1 | Track shuffle without repeats, album shuffle, weighted by rating, and "keep albums together" |
| Stop after current, sleep timer, fade to sleep | P1 | Timer by minutes or by "end of album" |
| Resume per long track | P2 | Remember the position in audiobooks, DJ mixes and long pieces |
| Quick skip | P2 | Configurable jumps (5, 10, 15, 30 s), as in Plexamp |
| Speed with pitch kept | P2 | Time-stretch option next to the existing speed knob, which changes pitch |
| Undo for destructive actions | P0 | "Removed 12 tracks. Undo" instead of confirmation dialogs |
| Command palette | P1 | Ctrl+K opens a search over every command, setting, album and track |
| Mini player and always-on-top | P1 | The existing HUD sizes (S, M, L) become real small windows |
| Car mode or big-screen mode | P3 | Huge buttons, readable from across the room |

### 4. Sound quality (audiophile)

| Feature | Priority | Detail |
| --- | --- | --- |
| Output device picker | P0 | `AudioContext.setSinkId` in the Web Audio engine, then native device lists |
| Match the file's sample rate | P1 | Open the audio context at the track's rate where possible to avoid a second resample |
| Native output backend | P1 | WASAPI exclusive on Windows; ALSA direct and PipeWire on Linux; bit-perfect when no processing is on |
| Signal path panel | P1 | Shows each step from file to device (format, bit depth, rate, resampler, DSP, volume, device mode), green when bit-perfect |
| Exclusive-mode quick toggle | P1 | One click, and the device is released at once when turned off (Spotify users ask for both) |
| ReplayGain | P0 | Read track and album gain; scan missing files with EBU R128 in the background; modes track, album or automatic; preamp |
| Clipping protection | P0 | Automatic headroom from EQ boosts, plus a true-peak limiter that can be turned off |
| Parametric EQ | P1 | Up to 20 bands of peaking, shelf and pass filters; the graphic EQ becomes a view of it |
| AutoEq import | P1 | Paste or drop an AutoEq `ParametricEQ.txt` file to correct a headphone model |
| EQ profiles per output device | P1 | Headphones and speakers keep separate curves; switch automatically with the device |
| Crossfeed | P2 | Bauer-style headphone crossfeed with a strength control |
| Channel tools | P2 | Swap left and right, invert polarity, mono, balance (mono and balance exist) |
| Format coverage | P1 | FLAC, ALAC, WavPack, APE, AIFF, WAV, Opus, Vorbis, MP3, AAC; hi-res up to 32-bit and 384 kHz; DSD as an optional later step |
| Technical info on every track | P1 | Codec, bitrate, bit depth, sample rate, channels, ReplayGain, file size and path |
| Spectrogram view | P2 | Spot fake lossless files (a hard cut near 16 kHz), loved by audiophile forums |
| Dynamic range and loudness meters | P2 | LUFS momentary and short-term, true peak, DR score per album |
| Goniometer and vectorscope | P3 | Joins the existing phase meter |
| Resampler and dither choices | P3 | For the native backend: quality presets and TPDF dither when software volume is used |
| Keep the fun DSP | P2 | Rooms, surface noise, loudness and width stay, labelled as effects that break bit-perfect |

### 5. Lyrics

| Feature | Priority | Detail |
| --- | --- | --- |
| Read embedded lyrics | P0 | ID3 `USLT` and `SYLT`, Vorbis `LYRICS` and `UNSYNCEDLYRICS`, MP4 `©lyr` |
| Sidecar files | P0 | `.lrc` beside the song, or in a lyrics folder, matched by file name or tags |
| Synced scrolling view | P0 | Current line highlighted and centred, smooth scroll, neighbours readable; see the Lyrics section |
| Word-by-word highlighting | P1 | Enhanced LRC `<mm:ss.xx>` word tags, with a sweep fill across each word |
| Click a line to seek | P1 | Clearly marked, with keyboard access |
| AI prompt workflow | P1 | The app writes a prompt for the songs missing lyrics; the user pastes the reply back; see the Lyrics section |
| Tap-to-sync editor | P1 | Paste plain lyrics, press a key on each line while the song plays, nudge with arrows, save as `.lrc` |
| Offset and speed fix | P1 | Shift a whole file by milliseconds when it runs early or late, saved per track |
| Translation and romanization lines | P2 | Second line under each lyric line, shown or hidden, like Apple Music's translation and pronunciation |
| Duet and background vocals | P2 | Lines tagged by singer, aligned left or right; background vocals smaller |
| Lyrics on the mini player and desktop | P2 | One-line or two-line floating lyric strip that stays on top |
| Karaoke mode | P3 | Big text and a vocal-reduction effect (mid/side cancel, already possible with the width node) |
| Export | P2 | Write lyrics back into file tags or as `.lrc` sidecars |

### 6. Customization

| Feature | Priority | Detail |
| --- | --- | --- |
| Command registry | P0 | Every action has an id, default label, icon and shortcut; the base for all button customization |
| Rebindable keyboard shortcuts | P1 | Any command on any key, with conflict warnings and reset |
| Theme tokens | P1 | Colours, fonts, sizes, radii, spacing, shadows, motion level, meter style, knob style and disc style in one theme file |
| Textures | P1 | Tiled images and generated surfaces (brushed metal, wood, paper, felt, carbon, film grain, CRT); per-region blend and opacity |
| Album-art-driven colour | P1 | Already in the code; becomes a theme option: off, accent only, full, or blurred art background |
| Layout engine | P1 | Panels (transport, art, lyrics, queue, library, EQ, meters, spectrum, waveform) arranged in splits and tabs |
| Layout presets | P1 | Hi-Fi Rack, Minimal, Lyrics First, Library Manager, Turntable, Cassette Deck, Pocket, Big Screen |
| Edit mode for buttons | P1 | A wrench button turns the UI editable: drag buttons, resize, change shape, colour, icon, label and action, then Done |
| Custom labels | P1 | Any text in the app can be overridden; stored as a personal language overlay |
| Languages | P1 | All strings in locale files; English plus a few starter languages; right-to-left support |
| Theme editor | P1 | Live preview, contrast warnings, export and import as a single `.stacktheme` file |
| Theme schedule and rules | P2 | Follow the OS light or dark mode, switch by time of day, or theme per album or playlist |
| Profiles | P2 | Whole setups (theme plus layout plus keys) saved and swapped, for example "Desk" and "Party" |
| Fonts | P2 | Pick any installed font per role (titles, body, numbers, lyrics) |
| Sound of the interface | P3 | Optional click, knob and tray sounds per theme |
| Classic skin import | P3 | Optional reader for user-made classic `.wsz` skins, as Webamp does, mapped onto the layout engine |
| Community sharing folder | P3 | A themes folder the app watches; drop a file in, it appears |

### 7. Visuals and now playing

| Feature | Priority | Detail |
| --- | --- | --- |
| Now Playing screen | P0 | Big art, title, artist, album, format badge, lyrics beside or under, queue one click away |
| Visualizer pack | P2 | Existing spectrum and scope plus spectrogram, circle, bars-on-art, particles; each colour-themed |
| Disc styles | P2 | CD, vinyl with tonearm, cassette with turning reels, or none; follows the theme |
| Animated backgrounds | P2 | Slow blurred art, or textures that breathe with the bass, always pausable |
| Full-screen and Theater mode | P2 | Art, lyrics and visualizer filling the screen, like MusicBee's Theater Mode |
| Album wall | P3 | Screensaver-like grid of covers that flips on each new song |

### 8. Speed and resources

| Feature | Priority | Detail |
| --- | --- | --- |
| Virtualized lists | P0 | Only visible rows are built, so 50,000 tracks scroll smoothly |
| Idle throttling | P0 | No redraw and no parameter updates when nothing changes; low frame rate when paused or hidden |
| Thumbnail cache | P0 | Small covers stored on disk once, loaded lazily |
| Performance budget checks | P1 | Automated checks that fail when start-up, play latency or memory go over budget (see Speed targets) |

### 9. Accessibility

| Feature | Priority | Detail |
| --- | --- | --- |
| Real DOM controls behind the canvas | P1 | Each canvas button mirrored by an accessible element so screen readers and Tab work |
| Scalable interface | P1 | UI scale from 75 % to 200 %; minimum 24 px hit targets |
| Reduced motion | P1 | Honour the OS setting; disc stops spinning, lyrics jump instead of glide |
| High-contrast and colour-blind safe themes | P1 | Meters that do not rely on red and green alone |

### 10. Delight

| Feature | Priority | Detail |
| --- | --- | --- |
| Liner notes | P3 | A notes field per album, shown like a CD booklet |
| Record shop shelf | P3 | 3D-ish spine view of albums, pulled out with a flick |
| Birthday mode | P3 | A nod to the gift: on a chosen date, the app wears a special theme |

## Lyrics: synced scrolling and the AI prompt workflow

Lyrics come from four places, tried in order: synced lyrics inside the file, a `.lrc` file beside it, the app's own lyrics store, then plain lyrics inside the file. When none exist, the app offers the AI prompt workflow and the tap-to-sync editor.

### How the lyrics view behaves

These rules come from [lyrics UX research](https://screensdesign.com/articles/mobile-music-lyrics-playback-ux/) and from how Apple Music and Spotify present lyrics.

- The current line is large and bright and sits about one third down the panel; past lines dim, the next two lines stay readable so the listener can read ahead.
- The active line is always computed from the audio clock, never from a separate timer, so it stays right after seeking, pausing and speed changes.
- Scrolling by hand pauses auto-follow; a "Back to now" button appears, and following resumes after 4 s of no scrolling or on that button.
- During instrumental gaps over about 5 s, no line is active; three dots pulse with the beat instead.
- Word-level files (enhanced LRC) fill each word from left to right as it is sung; line-level files fade the whole line in.
- Clicking a line seeks there; the gesture is marked by a hover cue, and the keyboard has the same action.
- States are explicit: "Synced", "Not synced" (plain text, scrolls with a gentle estimate the user can turn off), "Loading", "No lyrics".
- Long lines wrap without breaking timing; right-to-left scripts and mixed scripts render correctly; reduced-motion mode jumps instead of gliding.
- Lyric font, size, alignment, colours and blur of the background art all belong to the theme.

### Formats the app reads and writes

- **LRC**: `[mm:ss.xx]` per line; 2- and 3-digit fractions and single-digit minutes are all accepted, because players disagree ([Symfonium thread](https://support.symfonium.app/t/word-level-time-aligned-lyric-support-enhanced-lrc-file/2677)).
- **Enhanced LRC**: word tags `<mm:ss.xx>` inside a line, as described in the [LRC format](<https://en.wikipedia.org/wiki/LRC_(file_format)>).
- **Metadata tags** `[ar:]`, `[ti:]`, `[al:]`, `[length:]`, `[offset:]`.
- **Embedded tags**: ID3 `USLT` and `SYLT`, Vorbis `LYRICS`, MP4 `©lyr`.
- **Extensions of its own**, ignored by other players: `[tr:...]` translation lines and `v1:`/`v2:` singer prefixes.

### The AI prompt workflow (Teo's idea)

1. In Settings > Lyrics (or by right-clicking an album, playlist or selection), the user presses **Get lyrics with an AI**.
2. The app lists the selected songs without lyrics and builds a prompt in batches of 20 songs, because AI replies have length limits. Each song carries an id, artist, title, album, track number and exact duration.
3. The user presses **Copy prompt**, pastes it into Claude or another assistant with web search on, and waits.
4. The user copies the whole reply and presses **Paste reply**. The app finds the `LYRICPACK` block, checks every entry, and shows a review screen: matched, unsynced only, not found, and problems (for example a timestamp past the song's end).
5. The user previews any song with its lyrics scrolling, fixes the offset with a slider if needed, and presses **Save**. Lyrics are stored as `.lrc` files (next to the music or in the app's lyrics folder, by choice).
6. Songs still missing go into the next batch, or to the tap-to-sync editor.

The prompt the app generates looks like this (the app fills in the manifest):

```markdown
You are helping me fill in lyrics for my offline music player.
For each song in the manifest, search the web for its lyrics.
Prefer time-synced lyrics (LRC) from sources such as LRCLIB.
Match the version by artist, title, album and duration (within 3 seconds).

Reply with ONE block and nothing else, in exactly this format:

LYRICPACK v1
=== id: <id from the manifest>
status: synced | unsynced | instrumental | notfound
source: <URL you used, or none>
<lyrics: LRC lines like [01:23.45] text, or plain lines if unsynced>
=== end

Rules:
- Never invent or guess words. If unsure, use status: notfound.
- Timestamps must increase and stay below the song's duration.
- Keep the original language. Do not translate.
- Keep every song in the manifest, in order.

MANIFEST
id | artist | title | album | track | duration
S0142 | Example Artist | Example Song | Example Album | 3 | 03:41.27
```

**An honest limit.** Many AI assistants, Claude included, usually decline to reproduce the full text of copyrighted song lyrics, even for personal use. The workflow should be built to degrade well rather than depend on it:

- The parser accepts partial replies and marks refused songs as "not found" without breaking the batch.
- A second prompt mode asks the AI only for **where** synced lyrics exist (for example an LRCLIB page per song), never the text; the user opens those pages and drops the saved `.lrc` files onto the app.
- The app imports folders of `.lrc` files made by tools such as [LRCGET](https://www.github.com/tranxuanthang/lrcget), matching them to songs by name and duration.
- The tap-to-sync editor turns plain lyrics the user already has into synced ones in a few minutes.
- An **optional** "Look up lyrics online once" button that queries the open LRCLIB database for the selected songs would make the process nearly one click. It breaks the always-offline rule, so it should be off by default and clearly labelled; whether to include it is Teo's call.

Whatever the AI returns is treated as untrusted text: the app only parses the `LYRICPACK` block, never runs anything from it, and shows everything on the review screen before saving.

## Customization system

Customization is built as six stacked layers, each a plain data file, so a user can change one layer (say, button labels) without touching the others, and reset any layer on its own.

| Layer | What it controls | Stored as | Who edits it |
| --- | --- | --- | --- |
| 1. Commands | Every action: id, default label, icon, shortcut, whether it toggles | Built into the app | Developers only |
| 2. Key bindings | Which keys and mouse gestures run which commands | `keys.json` | Settings > Keys |
| 3. Language and labels | Every visible word; a personal overlay on top of the chosen language | `locales/*.json` plus `labels.json` | Language picker; right-click any label > Rename |
| 4. Theme | Colours, fonts, sizes, radii, spacing, shadows, textures, button shapes, knob, meter and disc styles, motion level | `.stacktheme` (a zip of `theme.json` and images) | Theme editor |
| 5. Layout | Which panels exist, where, at what size; which buttons sit in which toolbar, in what order, showing icon, text or both | `layout.json` | Edit mode (the wrench) |
| 6. Profile | A named bundle of theme, layout and keys, switched as one | `profiles/*.json` | Profiles menu |

### Buttons: look, place, action and label

In edit mode every button shows a frame. The user can:

- drag it to any toolbar slot or panel edge, or off the UI to hide it;
- resize it, and choose the shape (square, rounded, pill, circle, bevelled hi-fi key, pixel), fill, border, shadow and texture;
- show an icon, text or both, pick from the icon set or a user image, and type any label;
- choose its action: any command, a different command on right-click, or a short sequence (for example "EQ preset 3, then play");
- set a tooltip, then undo, redo, reset the button, or reset everything.

The same panel lists hidden buttons and commands that have no button yet, so nothing gets lost.

### Themes and textures

- **Tokens first:** a theme is about 60 named values (for example `accent`, `surface.raised`, `text.dim`, `radius.button`, `font.numbers`), so the whole app re-themes consistently.
- **Textures:** each surface can take a colour, a gradient, a tiled image, or a generated texture (brushed metal, wood grain, paper, felt, carbon fibre, film grain, CRT scanlines), with opacity and blend mode. Generated textures are drawn by code from a seed, so themes stay small.
- **Album-art colour** (already in `palette.js`): off, accents only, full, or a blurred art background, as Plexamp does.
- **Safety:** themes are data only. They cannot run scripts, so a downloaded theme cannot do harm.
- **Contrast check:** the editor warns when text falls below a 4.5:1 contrast ratio, reusing the existing `contrast()` helper.

**Starter themes** (all original designs): Holytron Rack (today's look), Studio Dark, Paper Light, Turntable Lounge (wood, vinyl, warm amber), Cassette Deck (reels and VU strips), Glass (blurred album art), Phosphor Terminal (green text, CRT) and Sixteen Colours (the TempleOS palette).

### Languages

- All of the roughly 300 strings move into locale files with ICU message format, so plurals and numbers work in every language ("1 track", "5 tracks").
- Starter languages could be English, Romanian, Spanish, German, French and Japanese; translators edit one JSON file.
- Custom labels are simply a personal locale overlay, so a renamed button keeps its new name in every theme and layout.
- The layout mirrors for right-to-left languages, and a pseudo-locale (stretched, accented text) is used in checks to catch clipped labels.

### Keeping customization approachable

[NN/g's guidance](https://www.nngroup.com/articles/customization/) shapes the rollout: the default must be excellent, customization is offered next to the thing it changes (right-click a button > Customize), advanced options sit one level deeper, every change can be reset, and nothing is asked at first launch.

## Speed targets

The app should feel instant: under 100 ms an action feels immediate, and under 400 ms people stay in flow (the [Doherty threshold](https://lawsofux.com/doherty-threshold/index.md)). These budgets are measured on a mid-range laptop with a 20,000-track library.

| Action | Budget | What blocks it today |
| --- | --- | --- |
| Cold start to a usable window | under 1.0 s | Library records parsed from one big `localStorage` string |
| Press play to first sound (local file) | under 150 ms | Whole-file decode before play |
| Next track (preloaded) | under 50 ms, no gap | Fixed 1.6 s crossfade |
| Seek | under 50 ms | Fine today with a decoded buffer; must stay fine with streaming decode |
| Search keystroke to results | under 50 ms | In-memory filter is fine at small sizes; needs an index at 20,000 tracks |
| Scroll the library | 60 frames per second | DOM rows are not virtualized |
| Import 1,000 files | under 60 s, usable while it runs | Every file decoded fully on import |
| Idle CPU while paused | under 1 % | Canvas redrawn and audio parameters re-set every frame |
| Memory while playing | under 300 MB | Decoded buffers kept up to a 300 MB budget |

Each budget becomes an automated check, in the same spirit as the repository's existing `check-perf` script, so a change that slows the app down fails before it ships.

## Build order

The order puts the foundations that everything else depends on first: a standalone shell, a real library, a solid engine and a command registry. Lyrics and customization follow because they need those pieces, and audiophile depth comes last because it needs native code. Each phase lists the prompts below that build it; a phase is done when its gate passes.

| Phase | Delivers | Prompts | Gate to move on |
| --- | --- | --- | --- |
| 1. Stand alone | The player as its own Windows and Linux app, no TempleOS code | 1 | Installs and plays a local folder on both systems |
| 2. Real library | Music indexed in place, database, fast lists | 2 | 20,000 tracks scan, search and scroll within budget |
| 3. Solid engine | Streaming decode, gapless, crossfade setting, device picker, ReplayGain, limiter | 3, 4 | Gapless test album joins with no click; play starts under 150 ms |
| 4. Commands and words | Command registry, key bindings, palette, languages, custom labels | 5, 6 | No hard-coded string or key left in the UI code |
| 5. Lyrics | Synced scrolling view, AI prompt workflow, tap-to-sync editor | 7, 8 | An album gets synced lyrics end to end in under 5 minutes |
| 6. Make it yours | Theme engine, textures, theme editor, layout engine, button edit mode, starter themes | 9, 10 | The Holytron rack is rebuilt as a theme plus layout, and a user can move and relabel any button |
| 7. Audiophile depth | Parametric EQ, AutoEq, per-device profiles, native exclusive output, signal path panel | 11, 12 | Bit-perfect output verified on Windows and Linux |
| 8. Polish and ship | Playlists and stats, now-playing visuals, accessibility, performance checks, release builds | 13 to 17 | All budgets and accessibility checks pass in a release build |

Phases 4 and 5 can run in parallel threads once phase 3 is done, as can prompts 13 and 14.

## Prompts for implementation threads

Each prompt below is ready to paste into a new thread. Paste the shared preamble first, then one numbered prompt. Each prompt names its goal, limits and how to know it is done.

### Shared preamble (paste before every prompt)

```markdown
Context: I am turning "The Stack", the music player inside my TempleOS-style gift project,
into a standalone, offline music player for Windows and Linux. The project folder is
C:\Users\Teo\Desktop\Stefan-A-Davis-claude-admiring-pascal-d6y0fh. The player's code is in
apps/hifi/ (index.js is the face and audio chain, lib_ui.js the library, library_io.js storage
and import, tags*.js tag reading, keep.js end-of-track logic, palette.js album-art colours).
The standalone app lives in stack-player/ at the repository root (created by prompt 1).
The roadmap is the doc "The Stack: roadmap to a standalone music player".

Rules for every thread:
- Read CLAUDE.md and follow its conventions (pure modules with Node checks, comments that
  explain why). Keep the TempleOS version in apps/hifi working; change it only if asked.
- Offline always: no network calls, accounts or telemetry.
- Every user action is a command in the command registry (once it exists); every visible
  word comes from the locale files (once they exist); no new hard-coded strings or keys.
- Respect the speed budgets: action feedback under 100 ms, play under 150 ms.
- Add or update Node checks for every pure module you touch, and run them.
- Finish with a short summary of what changed, how to test it, and what is left.
```

### 1. Standalone app shell

```markdown
Goal: create stack-player/, an Electron app that contains only the music player.
- Copy the apps/hifi modules it needs; replace every kernel dependency (wm.js, snd.js,
  vault.js, studio.js, buffs, trophies, Mixer, style_track) with small local modules or
  remove the feature. The game-score folders are dropped (keep a way to add them back later).
- Own window: frameless or native frame (setting), remembers size and position.
- Single instance; files and folders passed on the command line or by "Open with" are played.
- Settings and library data in the user data folder as JSON; portable mode when a file
  named "portable" sits next to the executable.
- electron-builder targets: Windows NSIS + portable, Linux AppImage + deb.
- OS media controls through navigator.mediaSession (title, artist, art, play/pause/next/prev/seek).
Done when: both builds install, open a music folder and play it, with no import from kernel/.
Ask me first whether stack-player/ should be a new repository instead of a folder.
```

### 2. Library in place

```markdown
Goal: replace the copy-into-vault library with an index of music where it already is.
- User chooses music folders; a scanner in a worker thread reads tags and covers without
  decoding audio (duration from headers). Reuse apps/hifi/tags*.js, and extend tags to:
  album artist, disc number, composer, BPM, comment, compilation, ReplayGain, lyrics, sort names.
- Store tracks, albums, artists, folders, plays and ratings in SQLite (better-sqlite3 or
  similar) in the main process; expose a small async API to the window.
- Watch folders for new, moved and deleted files.
- Waveform peaks computed lazily on first play and cached; cover thumbnails cached on disk.
- Virtualize every list and grid so 50,000 rows scroll at 60 fps.
- One-time migration of an existing TempleOS Stack library is optional; ask me.
Done when: a 20,000-track folder scans in the background, search answers within 50 ms,
and cold start stays under 1 s.
```

### 3. Playback engine

```markdown
Goal: instant, gapless, reliable playback.
- Stop decoding whole files before playing. Decode in chunks (for example WebCodecs
  AudioDecoder or a WASM decoder in a worker feeding an AudioWorklet ring buffer), so play
  starts within 150 ms and memory stays under 300 MB.
- Sample-accurate gapless joins; honour MP3 LAME/Xing and AAC iTunSMPB encoder delay and padding.
- Crossfade becomes a setting: off, fixed 0.5 to 12 s, or smart (detect trailing and leading
  silence). Automatically off when an album plays in track order.
- Output device picker using AudioContext.setSinkId; open the context at the track's sample
  rate when the device allows it.
- Idle throttling: no canvas redraw and no audio parameter updates while nothing changes;
  low frame rate when paused or hidden.
- Keep the existing chain (EQ, width, rooms, meters) working on top of the new source.
Done when: a gapless test album (I will provide one or make test tones) joins without a
click, play latency and memory are within budget, and idle CPU is under 1 %.
```

### 4. Loudness and clipping

```markdown
Goal: consistent volume without clipping.
- Read ReplayGain 2 tags (track and album gain and peak) from all supported formats.
- Scan files without tags in the background with EBU R128 (integrated loudness, true peak),
  store the results in the library, optionally write them to tags when the user asks.
- Modes: off, track, album, automatic (album when the queue is an album in order); preamp
  for tagged and untagged files.
- Automatic headroom when EQ or trim boost; a true-peak limiter after the chain that can be
  turned off; a clip indicator on the meters.
Done when: switching between a quiet and a loud album keeps perceived volume steady and
the clip indicator never lights with any preset at full boost.
```

### 5. Command registry, keys and palette

```markdown
Goal: every action in the player is a named command.
- Registry: id, default label key, icon, default shortcut, toggle state, enabled state.
- Move every existing action (play, skip, EQ presets 1 to 9, bypass, mono, style, search,
  library operations, etc.) into commands; buttons, menus and keys only call commands.
- Key bindings editor: rebind any command, detect conflicts, reset one or all; physical-key
  matching as the current digit handling does.
- Command palette on Ctrl+K: fuzzy search over commands, settings, albums, artists, tracks.
- Global hotkeys (optional) through Electron globalShortcut.
Done when: no event handler in the UI runs an action directly, and every shortcut can be changed.
```

### 6. Languages and custom labels

```markdown
Goal: every visible word can be translated or renamed by the user.
- Extract all UI strings (about 270 today) into locales/en.json using ICU message format
  (plurals, numbers, durations).
- Language picker; add Romanian as the second language, plus a pseudo-locale for testing
  clipped text.
- labels.json is a personal overlay: right-click any label or button > Rename; reset per label.
- Right-to-left layout support; fonts with wide script coverage (keep VT323 for the rack theme,
  with a fallback for missing glyphs).
Done when: switching language changes every word without a restart, and the pseudo-locale
shows no clipped or hard-coded text.
```

### 7. Lyrics engine and synced view

```markdown
Goal: beautiful synced lyrics.
- Parsers (pure, with checks): LRC with 2 or 3 digit fractions, enhanced LRC word tags
  <mm:ss.xx>, metadata tags and [offset:], plain text; embedded ID3 USLT and SYLT, Vorbis
  LYRICS and UNSYNCEDLYRICS, MP4 ©lyr; sidecar .lrc by name and in a lyrics folder.
- Lyrics panel: active line from the audio clock; current line large and about a third
  down; next lines readable; word fill for enhanced LRC; dots during gaps over 5 s; click a
  line to seek (with keyboard equivalent); manual scroll pauses following and shows
  "Back to now"; reduced-motion jumps instead of glides; RTL and mixed scripts.
- Per-track offset slider saved with the lyrics.
- Translation lines and singer prefixes as described in the roadmap.
Done when: lyrics stay in sync after seek, pause and speed changes, verified by a check that
feeds positions to the pure line-picker.
```

### 8. AI lyrics workflow and tap-to-sync

```markdown
Goal: get synced lyrics for a whole library in minutes, offline.
- "Get lyrics with an AI" for the selection or everything missing lyrics: build prompts in
  batches of 20 with a manifest (id, artist, title, album, track, exact duration) using the
  LYRICPACK v1 format from the roadmap; Copy prompt button; second mode that asks only for
  where synced lyrics exist, not the text.
- "Paste reply": parse only the LYRICPACK block (tolerate extra text, partial replies and
  refusals), validate timestamps against duration, show a review screen (synced, unsynced,
  instrumental, not found, problems) with preview and offset, then save as .lrc.
- Import a folder of .lrc files (for example from LRCGET), matched by name and duration.
- Tap-to-sync editor: paste plain lyrics, tap a key per line while playing, nudge with
  arrows, preview, save.
- Treat pasted text as untrusted data; never execute anything from it.
Done when: an album goes from no lyrics to synced lyrics through this flow in under 5 minutes.
```

### 9. Theme engine and editor

```markdown
Goal: themes as safe, shareable data.
- Define about 60 design tokens (colours, fonts per role, sizes, radii, spacing, shadows,
  motion level, knob, meter, button and disc styles) and route every colour and size in the
  canvas face and the DOM library through them. palette.js album-art colour becomes a theme
  option: off, accents, full, blurred art background.
- Textures per surface: colour, gradient, tiled image, or a generated texture drawn from a
  seed (brushed metal, wood, paper, felt, carbon, film grain, CRT), with opacity and blend.
- .stacktheme = zip of theme.json plus images; import by drag and drop; no scripts allowed.
- Theme editor with live preview, contrast warnings (reuse contrast()), undo, export.
- Ship original starter themes: Holytron Rack (today's look, pixel-identical as far as
  possible), Studio Dark, Paper Light, Turntable Lounge, Cassette Deck, Glass, Phosphor
  Terminal, Sixteen Colours.
Done when: switching themes re-skins everything without a reload, and a theme made in the
editor round-trips through export and import unchanged.
```

### 10. Layout engine and button edit mode

```markdown
Goal: users decide where everything goes and what every button does.
- Replace hard-coded coordinates in draw() with a layout model: panels (transport, art,
  lyrics, queue, library, EQ, meters, spectrum, waveform, now-playing) in splits and tabs,
  saved as layout.json. The canvas widgets become components that draw into a given rect.
- Toolbars hold buttons that point at commands (prompt 5). Edit mode (a wrench button):
  drag, resize, hide, choose shape, fill, texture, icon, label (through labels.json), primary
  and right-click command, or a short command sequence; undo, redo, reset one, reset all.
- A tray of hidden buttons and unused commands.
- Layout presets: Hi-Fi Rack, Minimal, Lyrics First, Library Manager, Turntable, Cassette
  Deck, Pocket, Big Screen. Profiles bundle theme + layout + keys.
Done when: the current Holytron face is rebuilt as a preset, and a user can move, restyle,
relabel and re-target any button and get it back with Reset.
```

### 11. Parametric EQ and headphone correction

```markdown
Goal: an EQ audiophiles respect, without losing the fun knobs.
- Parametric EQ engine: up to 20 bands of peaking, low and high shelf, low and high pass,
  each with frequency, gain and Q; draw the summed curve; the 8-knob graphic EQ becomes one
  view of the same engine.
- Import AutoEq ParametricEQ.txt (Equalizer APO format) by paste or drop, including preamp.
- Profiles per output device, switched automatically; per-album or per-genre override.
- A/B compare with level matching; automatic preamp from the highest boost.
- Optional Bauer-style crossfeed, channel swap and polarity invert.
Done when: an AutoEq file imports and its curve matches the source within 0.1 dB at each
band centre (checked in Node).
```

### 12. Native output and signal path (start with a spike)

```markdown
Goal: bit-perfect playback and an honest signal path display.
Step 1 (report back before building): compare a Rust native addon (napi-rs with cpal or
miniaudio, plus symphonia or FFmpeg for decoding) against a sidecar process, for WASAPI
exclusive on Windows and ALSA hw / PipeWire on Linux. Cover latency, gapless, packaging
size and how the existing Web Audio DSP would run (in Rust, or Web Audio as a fallback path).
Step 2: build the chosen backend behind a setting: Shared (Web Audio), Exclusive,
Bit-perfect (no DSP, volume locked at 100 % or hardware volume).
- Signal path panel: file format, bit depth, rate, decoder, resampler, each DSP stage,
  volume, device and mode; green when bit-perfect, amber when processed, with reasons.
- One-click exclusive toggle that releases the device at once; recover after sleep and
  device unplug.
Done when: a test file reaches the DAC unchanged (checked with a loopback or a bit-perfect
test file) on both systems.
```

### 13. Playlists, smart playlists and history

```markdown
Goal: organize and rediscover music.
- Playlists with folders; import and export .m3u8 with relative paths.
- Smart playlists from rules (field, operator, value; all or any; limit and sort), live.
- Ratings (1 to 5 with halves) next to favourites; pinned items at the top of the sidebar.
- Shuffle modes: no-repeat track shuffle, album shuffle, rating-weighted, albums kept together.
- Sleep timer, stop after current, history list, save queue as playlist.
- Local listening log with export (ListenBrainz-style JSON); offline year-in-review page.
Done when: a smart playlist like "rated 4+, not played in 90 days" updates as I play.
```

### 14. Now playing and visuals

```markdown
Goal: a now-playing experience worth leaving on screen.
- Now Playing screen: large art, title, artist, album, format badge, lyrics beside or under,
  queue one click away; full-screen Theater mode.
- Disc styles from the theme: CD (today's), vinyl with tonearm, cassette with reels, none.
- Visualizer pack: keep mirrored, bargraph and scope; add spectrogram, circular, particles,
  bars over art; all themed; pausable; reduced-motion aware.
- Mini player windows (S, M, L from the existing HUD) with always-on-top and a lyric strip.
Done when: every visual runs at 60 fps on a mid-range laptop and stops costing CPU when hidden.
```

### 15. Accessibility

```markdown
Goal: usable by keyboard, screen reader and low-vision users.
- Mirror every canvas control with an accessible DOM element (role, name, value, state);
  logical Tab order; visible focus ring in every theme.
- UI scale 75 % to 200 %; minimum 24 px targets; high-contrast theme; meters that do not
  rely on red and green alone; reduced-motion support everywhere.
- Announce track changes politely; never announce every lyric scroll.
Done when: a full session (open folder, find an album, play, change EQ, read lyrics) works
with only a keyboard and with a screen reader on Windows (NVDA) and Linux (Orca).
```

### 16. Performance budgets

```markdown
Goal: speed that cannot silently regress.
- Add automated checks (like scripts/check-perf.mjs) for: cold start, play latency, next-track
  gap, search latency at 20,000 tracks, scroll frame time, idle CPU, memory while playing,
  import throughput. Use generated test libraries and test tones, not my music.
- Profile and fix whatever misses the budgets in the roadmap's Speed targets table.
Done when: all checks pass in a release build and run in CI.
```

### 17. Release

```markdown
Goal: anyone can download and use it.
- Windows: signed-if-possible NSIS installer and portable zip; file associations; taskbar
  thumbnail buttons; tray.
- Linux: AppImage, deb and Flatpak; .desktop file, MIME types, icon; MPRIS confirmed.
- About page with version and licences of bundled libraries; a simple offline help page.
- A clean first-run screen: pick a music folder or start empty.
Done when: fresh virtual machines of Windows 11 and Ubuntu install, play and uninstall cleanly.
```

## Sources

The code findings come from reading `apps/hifi/`, `CLAUDE.md` and `package.json` in the project folder on 10 December 2026. Web pages opened:

- [Spotify: Desktop Exclusive Mode now available](https://community.spotify.com/t5/Community-Blog/Desktop-Exclusive-Mode-now-available/bc-p/7381114)
- [TechRadar: Spotify for Windows moves the queue to the side](https://www.techradar.com/computing/software/spotify-for-windows-11s-annoying-new-update-shoves-one-of-the-apps-most-important-features-to-the-side)
- [9to5Mac: everything new in Apple Music in iOS 26](https://9to5mac.com/2025/09/24/heres-everything-new-for-apple-music-in-ios-26/)
- [Android Authority: what YouTube Music must change](https://www.androidauthority.com/google-fan-wont-use-youtube-music-until-these-things-change-3640461/)
- [Plex forum: Plexamp settings explained](https://forums.plex.tv/t/how-to-plexamp-4-6-1-settings/724870)
- [SONE: native TIDAL client with bit-perfect output](https://github.com/mcklatz/sone)
- [Lyrics playback UX lessons](https://screensdesign.com/articles/mobile-music-lyrics-playback-ux/)
- [Symfonium forum: enhanced LRC word-level lyrics](https://support.symfonium.app/t/word-level-time-aligned-lyric-support-enhanced-lrc-file/2677)
- [multimedia.cx: Winamp and the march of GUI](https://multimedia.cx/eggs/winamp-and-the-march-of-gui/)
- [Nielsen Norman Group: customization](https://www.nngroup.com/articles/customization/)

Also referenced from search results: [LRC format](<https://en.wikipedia.org/wiki/LRC_(file_format)>), [LRCGET](https://www.github.com/tranxuanthang/lrcget), [Columns UI](https://yuo.be/columns-ui), [MusicBee](https://www.getmusicbee.com), [Strawberry](https://flathub.org/apps/org.strawberrymusicplayer.strawberry), [Webamp skins](https://docs.webamp.org/docs/features/skins/), [Doherty threshold](https://lawsofux.com/doherty-threshold/index.md), [AudioContext.setSinkId](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/setSinkId), [rsgain (ReplayGain 2 scanner)](https://github.com/complexlogic/rsgain), [AutoEq](https://medium.com/@jaakkopasanen/make-your-headphones-sound-supreme-1cbd567832a9).
