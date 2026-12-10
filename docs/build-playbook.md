# The Stack: build playbook for Claude Code

Dec 10, 2026 · for Teo · companion to `roadmap.md` (same folder)

This playbook turns the roadmap into prompts that Claude Code threads can run one after another or side by side. It has five kinds of prompt: **build** (B), **verify** (V), **observe** (O, look at what the app does), **listen** (L, check what the audio does) and the **orchestration plan** that says which prompts run in parallel, which wait, and how their work is merged without conflicts.

How to use it: a build thread gets the **Thread preamble** (section 3) followed by one prompt from section 5. Verify, observe and listen prompts are pasted the same way, into a fresh thread, so the checker does not share the builder's assumptions.

---

## 1. Decisions this plan is built on

### 1.1 Where the code lives

**A new private GitHub repository, `stack-player`, cloned on Teo's PC as `stack-player/` inside the gift project folder** (and added to that folder's `.gitignore`). Teo is asked to confirm this before B00 runs; if he picks "a folder inside the Stefan-A-Davis repo", the plan is the same with paths prefixed by `stack-player/` and CI filtered to that folder.

Why a separate repo:

- **Parallel threads need branches and a shared remote.** Eight threads writing into one folder on one PC would overwrite each other; branches plus pull requests make each thread's work separate until it is checked.
- **Small context for Claude.** The gift project's `CLAUDE.md` is 170 KB (about 45,000 tokens). A thread that reads it before every task wastes a quarter of its working memory. The new repo starts with a `CLAUDE.md` under 150 lines.
- **Fast CI.** The gift project's CI runs about 45 minutes of TempleOS checks. The player's CI should finish in under 10 minutes on Windows and Linux.
- **The gift stays safe.** `apps/hifi/` keeps working inside TempleOS; the standalone code is a copy that is free to change shape.
- **Private** because the gift project contains personal material, and nothing about the player needs to be public until Teo decides to release it.

### 1.2 Stack and why

| Choice | Picked | Why, and what was rejected |
| --- | --- | --- |
| App shell | **Electron** (same major as the gift project, 44.x) | Same Chromium on Windows and Linux, so Web Audio, AudioWorklet, `setSinkId` and canvas behave identically on both. The whole existing player (canvas face, Web Audio chain, DOM library, tag readers) is JavaScript and moves over unchanged. The gift project already has working electron-builder, sandbox, CSP and CI recipes to copy. **Tauri rejected**: on Linux it renders with WebKitGTK, whose Web Audio and AudioWorklet support is weaker and has no `setSinkId`, and the two systems would run two different browser engines, which doubles audio testing. Its smaller installer is not worth that for an audio app. |
| Language | **JavaScript ES modules + JSDoc types checked by `tsc --noEmit --checkJs`** | No build step (the existing code has none), but contracts between threads are type-checked, which is what keeps parallel work compatible. |
| Bundler | **None** | Files are served as-is from a custom protocol, as the gift project does. Fewer moving parts, faster threads. |
| Decoding | **FFmpeg as a bundled sidecar process** (pinned LGPL build), managed from the main process, streaming float PCM to an **AudioWorklet** ring buffer in the renderer | Covers every format on the roadmap (FLAC, ALAC, WavPack, APE, AIFF, WAV, Opus, Vorbis, MP3, AAC, hi-res, later DSD); honours MP3 LAME and Opus pre-skip gapless data; seeks quickly; gives EBU R128 scanning for free (`ebur128` filter); the same binary powers the listen tests. B09 starts with a 1-hour spike that confirms latency and AAC gapless; the fallback is WebCodecs `AudioDecoder` with JS demuxers. |
| Native exclusive output | **Decided by spike B08** (likely a Rust sidecar using `cpal`/WASAPI exclusive and ALSA `hw:`, fed the same PCM) | Kept out of the critical path. Everything up to phase 7 works with Web Audio shared output. |
| Library database | **`node:sqlite`** (built into the Node inside Electron) in a utility process | No native module to rebuild per platform. Fallback: `better-sqlite3` with `@electron/rebuild`. B05 verifies on both systems in CI. |
| Tests | **`node:test`** for pure modules (colocated `*.test.js`), **Playwright `_electron`** for end-to-end, observe and listen | Both already used by the gift project; no new test framework to learn. |
| Formatting and lint | **Prettier** + a small custom `check:rules` script | Rules that matter here are project-specific (no hard-coded strings, no direct handlers, no network, files under 300 lines). |

### 1.3 Repository layout (created by B00)

```
stack-player/
  CLAUDE.md                 short map + rules + commands (under 150 lines)
  package.json  electron-builder.yml  jsconfig.json  .github/workflows/ci.yml
  electron/                 main process only: main.js, preload.cjs, protocol.js, log.js, paths.js
    ipc/<area>.js           one file per area (settings, library, decode, devices, app ...)
  src/
    contracts/              JSDoc types + tiny working stubs that every thread codes against
    shared/<area>/          PURE modules: no DOM, no Node APIs, each with *.test.js
      tags/ lyrics/ dsp/ commands/ i18n/ settings/ theme/ layout/ library-model/ queue/
    main/<area>/            Node-side services: library (db, scanner worker, watcher), decode (ffmpeg), settings
    renderer/               index.html, app.js, and one folder per area:
      engine/ face/ library/ lyrics/ eq/ playlists/ settings/ theme/ layout/ nowplaying/ a11y/
  locales/<lang>/<namespace>.json     one file per area, so threads never edit the same file
  themes/                   starter theme sources
  tools/observe/  tools/listen/  tools/perf/  tools/rules/  tools/setup-cloud.sh
  fixtures/                 generated (gitignored); the generators are committed
  docs/decisions/NNN-*.md   one file per decision (ADR, 10 lines each)
  docs/handoff/<prompt-id>.md   one file per finished prompt
  artifacts/                screenshots, WAVs, reports (gitignored; uploaded by CI)
```

### 1.4 The contracts (why parallel work is possible)

B00 writes `src/contracts/` before any feature work. Each contract is a JSDoc type plus a **small working implementation or fake**, so a thread can build its area against the contract while the real thing is still being built in another thread.

| Contract | What it gives | Real version from |
| --- | --- | --- |
| `events.js` | Typed event bus (`on`, `off`, `emit`) | B00 (final) |
| `commands.js` | `register({id, labelKey, icon, keys, run, enabled, toggled})`, `run(id, args)`, `list()`; areas register in their own `commands.js` | B00 core, B11 keys and palette |
| `i18n.js` | `t(key, params)`, plurals and numbers, namespaced locale files, personal label overlay | B00 basic, B14 complete |
| `settings.js` | `get`, `set`, `subscribe`; each area declares defaults and migrations in `src/shared/settings/schema/<area>.js` | B00 (final) |
| `library.js` | Paged queries for tracks, albums, artists, folders; search; covers; change events. Includes `FakeLibrary` backed by a fixture JSON | B05 (real), B10 (UI) |
| `engine.js` | `load`, `play`, `pause`, `seek`, queue operations, `clock()` from the audio clock, events, devices, `stages()` for the signal path, DSP parameters. Includes `LegacyEngine` (the ported `decodeAudioData` path) | B02 (legacy), B09 (real) |
| `lyrics.js` | `LyricDoc`, `LyricLine {t, text, words?, tr?, voice?}` | B06 |
| `testhook.js` | `window.__stack` when `STACK_TEST=1`: `ready`, `state()`, `run(cmd)`, `clock()`, `tap.start()/stop()`, `perf()` | B00 stub, B03 and B04 complete |

Rule: a contract may gain **optional** fields in any PR. A **breaking** contract change needs its own small PR, merged before the PRs that depend on it.

---

## 2. How Claude Code is used efficiently here

These are the habits every prompt asks for. They exist because a thread's context is its scarcest resource and Teo's time is the second.

1. **Small, named scope.** Every prompt lists the paths it owns (may write) and the few files it should read first. Reading anything else needs a reason. Never read the gift project's root `CLAUDE.md`; `apps/hifi/` files are read only by the prompts that port them.
2. **Pure first.** Logic lives in `src/shared/` as pure functions with `node:test` checks, which run in milliseconds and need no window. The GUI layer stays thin. Most bugs are then caught without launching the app.
3. **Verify by exit code, not by eye.** A thread proves its work with commands that pass or fail (`npm test`, `npm run e2e -- <spec>`, `npm run listen -- <suite>`). Screenshots are taken to files and opened only when a check fails or for the final report, because every image costs context.
4. **Run the narrowest test first.** While working, run only the tests of the module being changed (`node --test src/shared/lyrics/`). Run the full suite once at the end.
5. **Plan briefly, then build.** Start each thread by writing a plan of at most 15 lines into the draft PR description, then implement without waiting for approval.
6. **Commit small, push often.** One logical change per commit; open a draft PR after the first commit, so the coordinator can see progress and CI runs early.
7. **No subagents unless the prompt says so.** Each one starts cold and re-reads the code. The only place this playbook allows them is a single `Explore` agent in B02, to map an 84 KB legacy file.
8. **Generated fixtures only.** Tests use generated tones, noise, sweeps and synthetic tag files, never Teo's music; they are tiny, deterministic and free of copyright.
9. **Leave a handoff, not a story.** Each thread ends by writing `docs/handoff/<id>.md` (what exists, how to use it, what is left, known issues, at most 40 lines) and updating its area's `README.md`. The next thread reads that, not the history.
10. **Ask only what cannot be decided by default.** If something is ambiguous, pick the option closest to the roadmap, record it in `docs/decisions/`, and continue.

---

## 3. Thread preamble (paste before every B, V, O and L prompt)

```markdown
You are working on "The Stack", a standalone offline music player for Windows and Linux,
in the GitHub repo Teodor-Popa-Ghiorghici/stack-player. Product goals and features are in
docs/roadmap.md; the build plan and your prompt's place in it are in docs/build-playbook.md.

Before anything else:
1. Read CLAUDE.md, then only the files your prompt names, then docs/handoff/ files of the
   prompts listed under "Depends on". Do not read other areas unless a failing check sends you there.
2. Create branch sp/<prompt-id>-<short-slug> from the latest main.
3. Write a plan of at most 15 lines, commit, push, and open a DRAFT pull request whose
   description holds the plan and the prompt's acceptance checklist.

Rules:
- Offline always: the app makes no network request, has no account and no telemetry.
  (Build scripts may download pinned, checksummed tools.)
- Write only inside the paths your prompt owns. Shared files (package.json, CI, CLAUDE.md,
  electron/ipc/index.js, src/contracts/) take additive edits only; never reorder or reformat them.
- Every user action is a command (src/contracts/commands.js). Every visible word comes from
  locales/<lang>/<area>.json through t(). Every setting is declared in
  src/shared/settings/schema/<area>.js. No hard-coded strings, keys or handlers in UI code.
- Logic goes in src/shared/ as pure modules with *.test.js beside them. Files stay under
  300 lines; split into siblings rather than grow one file. Comments explain why, not what.
- Speed budgets: action feedback under 100 ms, play under 150 ms, idle CPU under 1 %.
- While working, run only the tests you touched. Before finishing, run: npm run verify
  (types, rules, all unit tests) and the e2e, observe or listen suites your prompt names.
- Do not start subagents unless your prompt allows it.
- If blocked by a missing piece from another prompt, use the fake in src/contracts/ and
  note it in your handoff; do not build the other prompt's area yourself.

To finish:
- Write docs/handoff/<prompt-id>.md (at most 40 lines: what exists, how to use it,
  commands to verify, what is left, known issues) and update your area's README.md.
- Mark the PR ready for review only when every acceptance item is ticked with evidence
  (command and result). Then reply with: PR link, acceptance table, anything Teo must decide.
```

---

## 4. Orchestration plan

### 4.1 Where threads run

- **Build, verify, observe and listen threads run in cloud sessions with the `stack-player` repo attached.** The container is Linux; `tools/setup-cloud.sh` (from B00) installs FFmpeg, Xvfb, the Electron runtime libraries and Playwright. GUI steps run under `xvfb-run`; audio runs with a null output sink (`STACK_AUDIO_SINK=none`), which still renders every sample, so listen tests work without a sound card.
- **Windows is covered by CI** (`windows-latest` runs unit, e2e and listen suites) and by **V3 on Teo's PC** through Remote Control, for real devices, exclusive mode and a human ear. Teo's PC must be on only for V3 and L5.
- **Teo's folder** gets a clone of the repo as `stack-player/`; Teo can run `npm install` and `npm start` there at any time to try the latest `main`.

### 4.2 Waves

A wave starts when the prompts it depends on are merged. Prompts in one wave run in parallel threads; their owned paths do not overlap.

| Wave | Prompts (parallel) | Starts when | Gate at the end |
| --- | --- | --- | --- |
| 0 | **B00** Bootstrap and contracts | Teo confirms the repo | CI green on Windows and Linux with the empty shell |
| 1 | **B01** Electron shell · **B02** Port the face and legacy UI · **B03** Observe harness · **B04** Listen harness and fixtures · **B05** Library core · **B06** Lyrics core · **B07** DSP core · **B08** Native output spike (report only) | B00 merged | **G1 Stand alone**: the packaged app opens a fixture folder and plays it on both systems (CI e2e) |
| 2 | **B09** Playback engine · **B10** Library UI · **B11** Commands, keys and palette | B01, B02 merged (B09 also needs B04; B10 needs B05) | **G2 Real library** and **G3 Solid engine**: 20,000-track scan, search and scroll within budget; gapless join with no click; play under 150 ms |
| 3 | **B12** Loudness and clipping · **B13** Lyrics panel and sources · **B14** Languages and labels | B09 merged (B14 needs B10 and B11) | **G4 Commands and words**: no hard-coded string or key in UI code (`check:rules`) |
| 4 | **B15** AI lyrics, LRC import, tap-to-sync · **B16** Playlists, smart playlists, history · **B17** Parametric EQ and AutoEq · **B18** Theme engine and editor | B13, B14 merged (B17 needs B12) | **G5 Lyrics**: an album gets synced lyrics end to end in under 5 minutes |
| 5 | **B19** Layout engine and button edit mode · **B20** Native output and signal path | B18 merged; B20 needs B08 decision and B17 | **G6 Make it yours**: the Holytron rack is a theme plus a layout, any button can be moved and relabelled. **G7 Audiophile**: bit-perfect verified |
| 6 | **B21** Now playing, visuals, mini player · **B22** Accessibility · **B26** Depth and delight backlog (split into small items) | B19 merged | - |
| 7 | **B23** Performance budgets · then **B24** Release | All above merged | **G8 Ship**: all budgets and accessibility checks pass in a release build |
| optional | **B25** Online lyrics lookup (off by default) | Only if Teo says yes | - |

The most threads running at once is **8 in wave 1**. That is safe because every wave-1 prompt owns a separate folder, and five of them are pure modules or tools that touch nothing else.

```mermaid
graph LR
  B00 --> B01 & B02 & B03 & B04 & B05 & B06 & B07 & B08
  B01 & B02 --> G1((G1))
  B02 & B04 --> B09
  B02 & B05 --> B10
  B02 --> B11
  B09 & B07 --> B12
  B09 & B06 & B05 --> B13
  B10 & B11 --> B14
  B13 & B14 --> B15
  B10 & B14 --> B16
  B12 --> B17
  B14 & B11 --> B18
  B18 & B11 --> B19
  B08 & B09 & B17 --> B20
  B19 & B13 --> B21
  B19 --> B22
  B21 & B22 & B20 & B16 & B15 --> B23 --> B24
```

### 4.3 Verify, observe and listen in the flow

| When | Run | Why |
| --- | --- | --- |
| Every PR marked ready | **V1** PR review (fresh thread) | An independent reader checks the diff against the acceptance list and the rules |
| Every PR that touches UI | **O1** in that PR's CI (automatic screenshots) and in V1 when a screen changed | Catches broken layouts without a human |
| Every PR that touches engine, DSP, decode or loudness | The matching **L** suite in CI; **L1** to **L4** in V1 | Audio regressions are silent to code review |
| End of each wave | **V2** gate check on `main`, then **V4** regression sweep | One report per wave for Teo; nothing advances on a red gate |
| After G3, G7 and before release | **V3** on Teo's PC, with **L5** and **L6** | Real hardware, real ears |
| When anything breaks and the cause is unclear | **O2** live debug | Logs, console and IPC trace instead of guessing |
| After G2, G3 and in B23 | **O3** performance probe | Budgets measured, not assumed |

### 4.4 Branches, pull requests and merging

- **One prompt, one branch, one PR.** Branch `sp/<id>-<slug>`; squash merge into `main`.
- **Ownership table** (section 5 lists each prompt's owned paths). A thread writes only there, plus additive edits to shared files.
- **Conflict-free by design**: locales, commands, settings schemas, IPC handlers and docs are one file per area. The only shared lists are `electron/ipc/index.js`, `package.json` and CI, where edits are one added line each and a conflict is resolved by keeping both lines.
- **Before merge**: rebase on `main`, `npm run verify` green, CI green on both systems, V1 says "merge".
- **Who merges**: the coordinator merges a PR only after Teo says so, or after Teo gives a standing yes such as "merge any PR that passes CI and V1". Until then each PR waits for Teo's word.
- **After a merge**, threads still running in that wave rebase at their next commit; if the rebase touches their owned paths, they re-run their tests.
- **Gates are hard.** A wave does not start until the previous gate's V2 report is green, except for prompts whose dependencies are already merged (they may start early).
- **Handoffs**: `docs/handoff/<id>.md` is the only memory between threads. The coordinator reads the handoff and the PR's acceptance table, not the thread.

### 4.5 What the coordinator does at each step

1. Paste **preamble + prompt** into a new thread, one per prompt in the wave.
2. When a thread reports a ready PR, start a **V1** thread for it.
3. On V1 "merge" and Teo's yes (or standing yes), merge; tell the other threads in that wave to rebase.
4. When the wave's prompts are merged, start **V2** for the gate, then **V4**; summarize both to Teo in a few lines with the screenshots contact sheet.
5. Start the next wave.

---

## 5. Build prompts

Each prompt has: **Depends on**, **Owns** (paths it may write), **Read first**, the prompt, and **Done when** (the acceptance list copied into the PR).

### B00 · Bootstrap, skeleton and contracts

Wave 0 · Depends on: Teo's yes for the repo · Owns: everything (first commit)
Read first: the roadmap (`/mnt/project-files/music-player/roadmap.md` or `docs/roadmap.md` once copied); from the gift project only `package.json`, `electron-builder.yml`, `electron/` (main, preload, protocol, resolve), `.github/workflows/build.yml`, and the first 90 lines of its `CLAUDE.md`.

```markdown
Goal: create the stack-player repository with a running empty app, the tooling, and the
contracts every later thread builds against. No player features yet.

1. Create the private repo Teodor-Popa-Ghiorghici/stack-player (Teo approved this), with
   main protected by CI. Copy roadmap.md and build-playbook.md into docs/.
2. Layout exactly as in playbook section 1.3. package.json: type module, Electron 44.x
   (same as the gift project), electron-builder, playwright, typescript (checkJs only),
   prettier. Scripts:
   start, verify (= typecheck + check:rules + test), test (node --test over src/**/*.test.js),
   e2e, observe, listen, perf, pack, dist, dist:win, dist:linux, fixtures.
3. Electron shell skeleton adapted from the gift project's electron/ folder: custom
   protocol stack://app/ serving only src/ and locales/ and themes/, sandboxed renderer,
   contextIsolation, strict CSP, all outbound network blocked, single instance, window
   size remembered. App id com.thestack.player, product name The Stack (write them in
   docs/decisions/001-app-identity.md as frozen, like the gift project's saves rule).
   userData overridable by STACK_USER_DATA.
4. Logging: electron/log.js writes JSON lines to <userData>/logs/stack.log and to
   $STACK_LOG_FILE when set; renderer console messages and uncaught errors are forwarded
   with source tags. Levels via STACK_LOG=debug|info|warn.
5. Contracts in src/contracts/ (playbook section 1.4): events, commands, i18n, settings,
   library (+FakeLibrary reading fixtures/library-fake.json), engine (+ a NullEngine that
   advances a fake clock), lyrics (types), testhook. Implement events, commands core,
   settings (JSON in userData via IPC, per-area schema files with defaults and versioned
   migrations) and a basic i18n (namespaced locale files, {name} params, plural one/other).
   Each with node:test checks.
6. Test hook: when STACK_TEST=1, preload exposes window.__stack with ready, state(),
   run(cmd, args), clock(), perf(); tap and the rest are stubs B03/B04 complete.
7. tools/rules/check-rules.mjs: fails on files over 300 lines, http(s) URLs in src/ or
   electron/, imports from outside the repo, and (as warnings until G4) string literals in
   renderer UI calls and addEventListener handlers that do more than call a command.
8. tools/setup-cloud.sh for cloud sessions: Node 22+, ffmpeg, xvfb, Electron runtime libs,
   Playwright deps. Idempotent. Document in CLAUDE.md.
9. CI (.github/workflows/ci.yml): matrix windows-latest and ubuntu-latest; npm ci, verify,
   e2e (under xvfb on Linux), upload artifacts/. Target under 10 minutes. A nightly job
   runs the full listen and observe suites.
10. CLAUDE.md under 150 lines: one-paragraph purpose, layout map, the rules from the
    preamble, commands, where handoffs live, and "never read the gift project's CLAUDE.md".
11. One e2e spec: the app launches, window.__stack.ready resolves, no console errors.

Done when:
- [ ] npm run verify and npm run e2e pass locally under xvfb and in CI on both systems
- [ ] npm run pack produces an unpacked app on Linux; CI produces one on Windows
- [ ] check:shell-style test proves no outbound request leaves the app
- [ ] every contract has a JSDoc type, a working stub or fake, and tests
- [ ] CLAUDE.md is under 150 lines; docs/handoff/B00.md written
```

### B01 · Electron shell features

Wave 1 · Depends on: B00 · Owns: `electron/`, `electron-builder.yml`, `build/` (icons), `src/main/settings/`, `src/main/app/`
Read first: `CLAUDE.md`, `docs/handoff/B00.md`, `electron/`, roadmap section 1 (Standalone foundation).

```markdown
Goal: the shell behaves like a real desktop player on Windows and Linux.
- Open-with and drag onto the icon: audio files, folders, .m3u8, .lrc, .stacktheme.
  Command-line args: files play, --enqueue adds. Second instance forwards its args to the
  running window (single instance already exists) and focuses it.
- File associations and MIME types in electron-builder (Windows NSIS, Linux .desktop).
- Portable mode: if a file named "portable" sits next to the executable, userData lives
  in ./data beside it.
- Window: native or frameless frame (setting), size, position and maximized state
  remembered per display; restore onto a visible display if one was unplugged.
- Crash-safe state: the renderer saves queue, position, volume and view through settings
  at most every 2 s and on quit; after a forced kill the app restores within 2 s of state.
- OS media controls via navigator.mediaSession wired to engine commands (title, artist,
  album, art, play, pause, next, previous, seekto, position state) - Windows overlay and
  Linux MPRIS both come from Chromium.
- Tray icon and close-to-tray (setting, off by default); global media-key shortcuts.
- Targets: Windows NSIS + portable; Linux AppImage + deb (Flatpak is B24).
- Settings schema for everything above in src/shared/settings/schema/app.js.
Done when:
- [ ] e2e: launching with a fixture file path plays it (NullEngine/LegacyEngine clock moves)
- [ ] e2e: second launch with another file enqueues it in the first window; only one process
- [ ] e2e: kill -9 then relaunch restores queue, track and position within 2 s
- [ ] portable mode test writes nothing to the OS userData folder
- [ ] dist:linux and dist:win (CI) produce installers; check that the deb installs in CI
```

### B02 · Port the rack face and legacy UI

Wave 1 · Depends on: B00 · Owns: `src/renderer/face/`, `src/renderer/legacy/`, `src/renderer/engine/legacy/`, `src/shared/palette/`, `src/renderer/app.js`
Read first: `CLAUDE.md`, `docs/handoff/B00.md`, then from the gift project's `apps/hifi/`: `index.js`, `palette.js`, `keep.js`, `lib_ui.js`, `style.css` (you may start **one Explore subagent** to map `index.js`, 84 KB, into a list of its parts with line ranges before reading it).

```markdown
Goal: the existing Holytron hi-fi rack face and its library tab run inside the new app,
with every TempleOS dependency cut, so the standalone app plays music from day one.
- Copy, don't rewrite: bring over the canvas face (transport, disc, LCD, amp, meters,
  spectrum, scope, waveform scrubber), the Web Audio chain (trim, 8-band EQ, bass,
  loudness, width, balance, speed, rooms, surface noise, mono, A/B), palette.js, keep.js
  and the DOM library tab. Split anything over 300 lines into sibling files by concern.
- Replace kernel dependencies (wm.js, snd.js, vault.js, studio.js, buffs, trophies, Mixer,
  style_track, StackRemote/HUD) with small local modules or remove the feature. List each
  replacement in docs/handoff/B02.md. Game-score folders are dropped.
- Wrap the old decodeAudioData playback as LegacyEngine implementing the engine contract,
  so the rest of the app talks only to the contract (B09 replaces it).
- Library tab reads from the library contract (FakeLibrary for now); importing files goes
  through the contract too, not into browser storage.
- Keep visual parity: the face must look like the gift project's at 1x and 2x.
  Leave existing strings and handlers as they are (B11 and B14 move them); only new code
  follows the command and t() rules.
Done when:
- [ ] e2e: open a fixture folder through the fake library, press play, the clock advances,
      next and previous work, EQ preset keys 1-9 change the EQ
- [ ] O1 screenshots of the face at 1x and 2x saved; a side-by-side with a screenshot of the
      gift project's Stack (taken by the same script against apps/hifi in plain Chromium)
      differs only where a removed kernel feature was
- [ ] no import resolves outside the repo; check:rules passes (warnings allowed)
- [ ] the gift project is untouched
```

### B03 · Observe harness

Wave 1 · Depends on: B00 · Owns: `tools/observe/`, `tools/perf/`, `src/contracts/testhook.js` (completion), `test/e2e/helpers/`
Read first: `CLAUDE.md`, `docs/handoff/B00.md`, `src/contracts/testhook.js`, the gift project's `scripts/pngdiff.mjs` and `scripts/check-perf.mjs` (patterns only).

```markdown
Goal: any thread can launch the app headless, drive it, and get screenshots, logs and
timings as files with one command.
- tools/observe/run.mjs: launches Electron through Playwright _electron with a temp
  STACK_USER_DATA, STACK_TEST=1, STACK_AUDIO_SINK=none, an optional fixture library, and
  runs a scenario file (JSON or .mjs: steps like command, click by test id, wait for state,
  screenshot name). Writes artifacts/observe/<run>/: PNGs, console.jsonl, main.log,
  ipc.jsonl (when STACK_LOG=debug), perf.json, report.md (one line per step, pass/fail).
- Scenarios: tour.mjs (every view and dialog that exists, skipping ones that are absent),
  smoke.mjs (open, play, pause, seek, next, quit).
- Contact sheet: one PNG grid of all screenshots with captions, so a reviewer opens one image.
- Visual diff: compare to baselines in test/baselines/ (pixel diff with threshold, diff
  images written); --update-baselines flag.
- Fail the run on any console error or uncaught exception unless listed in
  tools/observe/known.json with a reason.
- tools/perf/: probes for cold start to ready, play-to-first-audio (from the tap), next
  track gap, search latency, scroll frame times, idle CPU (process.getCPUUsage over 10 s
  paused), memory while playing. Output perf.json and a table vs the roadmap budgets.
- Document usage in tools/observe/README.md in under 40 lines.
Done when:
- [ ] npm run observe -- tour produces a contact sheet and report.md under xvfb and on
      Windows CI
- [ ] a planted console.error makes the run fail; listing it in known.json makes it pass
- [ ] npm run perf prints the budget table (values may miss budgets at this stage)
```

### B04 · Listen harness and fixtures

Wave 1 · Depends on: B00 · Owns: `tools/listen/`, `tools/fixtures/`, `src/renderer/engine/tap/`
Read first: `CLAUDE.md`, `docs/handoff/B00.md`, `src/contracts/engine.js`, `src/contracts/testhook.js`.

```markdown
Goal: audio behaviour can be checked by numbers, without a human listening.
- tools/fixtures/make.mjs (uses ffmpeg; deterministic; output in fixtures/, gitignored,
  cached by a hash of the generator):
  * gapless set: one continuous 30 s signal (1 kHz sine + slow sweep) cut into 3 tracks at
    sample positions that do not fall on codec frame edges; encoded as WAV, FLAC, ALAC,
    MP3 (LAME, with gapless header), AAC (m4a, iTunSMPB), Opus, Vorbis, AIFF, WavPack
  * loudness set: pink noise at -23, -14 and -9 LUFS, with and without ReplayGain tags
  * sweep and impulse files at 44.1, 48, 96 and 192 kHz, 16 and 24 bit
  * silence-edged tracks (2 s tail fade, 1 s lead silence) for smart crossfade
  * a "hot" track with intersample peaks above 0 dBTP
  * tag fixtures: every tag field of the roadmap's full tag model, embedded lyrics (USLT,
    SYLT, Vorbis LYRICS, MP4 lyr), sidecar .lrc and enhanced .lrc files, covers
  * a generated library of N tracks (default 200, --tracks 20000) with varied tags, made
    from tiny silent files, for scale tests
- Tap: an AudioWorklet node at the very end of the chain (after the limiter, before the
  destination) that, in test mode, records the exact output samples; window.__stack.tap
  .start()/.stop() returns a 32-bit float WAV path. Works with STACK_AUDIO_SINK=none.
- Offline render: tools/listen/render.mjs renders a file through the decode path only
  (no DSP) to WAV, for null tests independent of the UI.
- tools/listen/analyze.mjs (pure functions in tools/listen/lib/, with tests): peak,
  true peak (4x oversampled), RMS, integrated and short-term LUFS (reusing
  src/shared/dsp/r128.js when B07 lands; a local copy until then), DC offset, clicks
  (sample-to-sample jumps above what the local signal predicts), gaps (runs of digital
  silence or phase breaks at known join points), null test against a reference
  (residual in dBFS), magnitude response from a sweep, sample rate and bit depth.
- Suites, each a spec printing a table and failing on thresholds:
  decode (L1), gapless (L2), loudness (L3), dsp (L4). Suites may skip parts whose engine
  features do not exist yet, saying "pending" instead of passing.
Done when:
- [ ] npm run fixtures builds all sets in under 2 minutes on CI
- [ ] analyze.mjs detects a planted 1-sample click, a 10 ms gap and a 0.5 dB level error
      in synthetic tests
- [ ] npm run listen -- decode runs against LegacyEngine and prints a table
```

### B05 · Library core

Wave 1 · Depends on: B00 · Owns: `src/shared/tags/`, `src/shared/library-model/`, `src/main/library/`, `electron/ipc/library.js`
Read first: `CLAUDE.md`, `docs/handoff/B00.md`, `src/contracts/library.js`; gift project `apps/hifi/tags*.js`, `tags_check.js`, `library_io.js` (only for what is imported, not for how it is stored).

```markdown
Goal: music is indexed where it is, fast, in a real database.
- Port tags*.js into src/shared/tags/ (pure, reads from a byte source interface so it works
  on partial reads). Extend to the full tag model in the roadmap: album artist, disc
  number, composer, conductor, BPM, key, mood, comment, label, ISRC, compilation, sort
  names, ReplayGain track/album gain and peak, lyrics (USLT, SYLT, Vorbis LYRICS and
  UNSYNCEDLYRICS, MP4 lyr), technical info (codec, bitrate, bit depth, rate, channels).
  Add AIFF, WavPack, APE headers. Duration from headers only (Xing/VBRI/frame count for
  MP3, STREAMINFO, mvhd/mdhd, Ogg granule of last page, WAV/AIFF size).
- Database: node:sqlite in an Electron utility process (fallback better-sqlite3; record
  the outcome in docs/decisions/). Schema with versioned migrations: tracks, albums,
  artists, folders, covers, plays, ratings, lyrics refs, replaygain. FTS5 index for search
  with accent folding; Japanese and Korean input keeps working (port the existing fold).
- Scanner: worker_threads pool reading only the first and last few hundred KB of a file;
  batched inserts; progress events; resumable; skips unchanged files by size+mtime.
- Watcher: new, changed, moved (same size+tags in another path within one scan) and
  deleted files while the app runs; debounced.
- Covers: embedded or folder images, thumbnails (128 and 512 px) cached on disk by hash.
- Implement the library contract over IPC, replacing FakeLibrary when the setting is on.
Done when:
- [ ] tags tests cover every tag fixture from B04 (or the local fixtures if B04 has not
      merged; reconcile at rebase)
- [ ] a generated 20,000-track library scans in under 60 s on CI Linux with the UI
      responsive (main thread event-loop delay under 50 ms during the scan)
- [ ] search over 20,000 tracks answers in under 50 ms (p95 over 100 queries)
- [ ] moving a folder on disk keeps plays and ratings attached to the moved tracks
```

### B06 · Lyrics core (pure)

Wave 1 · Depends on: B00 · Owns: `src/shared/lyrics/`, `src/contracts/lyrics.js` (completion)
Read first: `CLAUDE.md`, roadmap section "Lyrics: synced scrolling and the AI prompt workflow".

```markdown
Goal: every lyrics format and the AI workflow's text handling as pure, tested modules.
- Parsers: LRC (mm:ss.xx with 2- or 3-digit fractions, single-digit minutes, several
  timestamps on one line), enhanced LRC word tags <mm:ss.xx>, metadata [ar:] [ti:] [al:]
  [length:] [offset:], the app's own [tr:] translation lines and v1:/v2: singer prefixes,
  plain text, SYLT frames (from tag bytes delivered by src/shared/tags).
- Writer: LyricDoc to LRC and enhanced LRC; round trip is lossless for valid input.
- Line picker: given a LyricDoc, a position in seconds and an offset, return the active
  line, word progress (0..1 per word), gap state (no line active in gaps over 5 s) and the
  next lines. Pure, O(log n).
- Sidecar matcher: choose the .lrc for a track by same basename, by a lyrics folder with
  "artist - title", or by normalized tags plus duration within 3 s.
- AI workflow text: build prompts in batches of 20 (LYRICPACK v1 format exactly as in the
  roadmap, plus the "where to find" mode that asks only for source URLs); parse replies:
  find the LYRICPACK block among other text, tolerate partial replies, refusals, code
  fences and Windows line endings; validate (increasing timestamps, below duration, known
  ids); return per-song status and problems. Never evaluate anything from the reply.
Done when:
- [ ] tests include malformed and hostile inputs (huge lines, 100,000 lines, HTML, script
      tags, timestamps out of order) and none throws
- [ ] line picker test feeds positions across seek, pause and 0.5x/2x speed and always
      returns the line the timestamps say
- [ ] round-trip tests for every fixture .lrc
```

### B07 · DSP core (pure)

Wave 1 · Depends on: B00 · Owns: `src/shared/dsp/`
Read first: `CLAUDE.md`, roadmap section 4 (Sound quality).

```markdown
Goal: the maths of every sound feature, tested in Node to a tenth of a decibel.
- Biquad designs (RBJ cookbook): peaking, low/high shelf, low/high pass, with frequency,
  gain, Q; magnitude response of a chain at any frequency; summed curve for drawing.
- Graphic EQ (the existing 8 bands) expressed as parametric bands.
- AutoEq / Equalizer APO ParametricEQ.txt parser (Preamp, Filter n: ON PK/LSC/HSC/LP/HP
  Fc Gain Q) with tolerant whitespace and comments.
- Automatic preamp: headroom = highest positive gain of the summed curve.
- EBU R128: K-weighting, gating, integrated, momentary, short-term, loudness range;
  true peak with 4x oversampling. ReplayGain 2 values from R128 (reference -18 LUFS).
- ReplayGain modes logic: track, album, auto (album when the queue is an album in track
  order); preamp for tagged and untagged; clipping prevention from peak.
- Look-ahead true-peak limiter design (pure DSP on Float32Array blocks, also usable in an
  AudioWorklet), with gain reduction output for the meter.
- Bauer crossfeed coefficients for strength levels.
Done when:
- [ ] R128 matches the EBU Tech 3341 test signals' expected values within 0.1 LU
      (generate the signals in tests)
- [ ] AutoEq import of three sample files matches their curves within 0.1 dB at each band
      centre
- [ ] limiter output never exceeds -1 dBTP on the hot fixture signal
```

### B08 · Native output spike (report only)

Wave 1 · Depends on: B00 · Owns: `docs/decisions/0xx-native-output.md`, `spikes/native-output/` (throwaway, not merged into the app)
Read first: `CLAUDE.md`, roadmap section 4, prompt 12 in the roadmap.

```markdown
Goal: decide how bit-perfect and exclusive output will be built, before anyone builds it.
Compare, with a tiny working prototype for the top choice:
  A. Rust sidecar process (cpal with WASAPI exclusive on Windows, ALSA hw: on Linux;
     PipeWire through ALSA), fed float or integer PCM over a pipe or shared memory
  B. Rust native addon through napi-rs, same libraries
  C. Keep Web Audio only (shared mode) and document the limits
Measure or estimate: latency, gapless across tracks (the sidecar must accept the next
track's PCM before the current one ends), device switch and unplug recovery, sleep/wake,
packaging size, CI build time on both systems, how the existing DSP would run (in Rust,
or keep Web Audio for processed modes and use native only for bit-perfect).
Prototype: play a 24/96 WAV bit-perfect to a device on Linux CI's null ALSA device
(snd-aloop if available) and prove the bytes match with a hash of the loopback capture.
Write the decision (max 60 lines) with a recommendation and the B20 plan. Do not merge
the prototype into src/.
Done when:
- [ ] decision document merged; prototype code pushed to the spike branch only
```

### B09 · Playback engine

Wave 2 · Depends on: B02, B04 (B07 optional) · Owns: `src/renderer/engine/` (except `legacy/` and `tap/`), `src/main/decode/`, `src/shared/queue/`, `electron/ipc/decode.js`, `electron/ipc/devices.js`, `vendor/ffmpeg/` fetch script
Read first: `CLAUDE.md`, handoffs B02 and B04, `src/contracts/engine.js`, `src/renderer/engine/legacy/` (to keep the DSP chain).

```markdown
Goal: instant, gapless, reliable playback that replaces LegacyEngine.
Step 1 (spike, at most 1 hour, record in docs/decisions/): confirm FFmpeg sidecar latency
(spawn to first PCM under 80 ms on CI), accurate seek, and that MP3 LAME and AAC iTunSMPB
and Opus pre-skip gapless trimming are honoured, using the L2 fixtures. If AAC gapless
fails, trim from the iTunSMPB tag ourselves. If latency fails, keep a warm FFmpeg process.
Step 2, build:
- Decode service in main: pinned FFmpeg (scripts fetch per platform with checksums into
  vendor/ffmpeg/, bundled by electron-builder), one process per playing and preloading
  track, float32 PCM at the file's rate, chunks over a MessagePort to the renderer.
- AudioWorklet player with a ring buffer per track; sample-accurate scheduling of the
  next track; buffers kept short so memory stays under 300 MB.
- Context sample rate: open at the track's rate when the device supports it, else let the
  context resample; report which happened through stages().
- Gapless joins; crossfade setting: off, fixed 0.5-12 s, smart (uses silence detection
  from the decoder's first and last seconds); automatically off when the queue is an
  album in track order.
- Queue model in src/shared/queue/ (pure): play next, add, remove, move, history,
  repeat, shuffle (no-repeat), peekNext decided once (keep the keep.js lessons).
- Output device picker with AudioContext.setSinkId; device list from enumerateDevices;
  STACK_AUDIO_SINK=none support for tests.
- Idle throttling: the face redraws only on change, at a low rate when paused, not at all
  when hidden; DSP parameters set on change, never per frame.
- The existing DSP chain from the legacy engine runs after the worklet unchanged.
- stages(): file format, decoder, rate conversions, each DSP stage and whether it is
  active, output device and mode, for the signal path panel later.
Done when:
- [ ] L2 gapless suite: every format joins with no click and no gap (max residual at the
      join under -90 dBFS against the continuous reference)
- [ ] L1 decode suite: lossless formats null-test to silence (below -140 dBFS)
- [ ] play to first audio under 150 ms (p95, warm), seek under 50 ms, measured by perf
- [ ] idle CPU while paused under 1 % (perf), memory while playing under 300 MB
- [ ] all B02 e2e tests still pass with the new engine; LegacyEngine deleted
```

### B10 · Library UI

Wave 2 · Depends on: B02, B05 · Owns: `src/renderer/library/`, `locales/en/library.json`, `src/shared/settings/schema/library.js`, `src/renderer/library/commands.js`, `src/renderer/firstrun/`
Read first: `CLAUDE.md`, handoffs B02 and B05, `src/contracts/library.js`, `src/renderer/legacy/` (the old library tab, to keep its behaviour).

```markdown
Goal: a fast library that scales to 100,000 tracks.
- Views: albums (grid, grouped by disc with total length and format), artists, genres,
  years, folders, composers, tracks (table with chosen columns); sources sidebar as today
  (favourites, recently added, most played, up next, folders).
- Virtualized list and grid components (only visible rows exist), keyboard navigation,
  multi-select, drag to queue.
- Search box with results while typing (library contract FTS), accents and CJK preserved.
- Existing operations ported as commands: play, play next, queue, edit info, batch labels,
  album editor, autosort into genre folders, move to folder.
- Undo instead of confirmation dialogs for destructive actions ("Removed 12 tracks. Undo").
- First-run screen: "Where is your music?" with folder picker, or start empty. Nothing else.
- Thumbnails lazy-loaded from the cover cache.
- All strings through t() in locales/en/library.json; all actions registered as commands.
- Replace src/renderer/legacy/ library tab and delete it.
Done when:
- [ ] e2e: first run, pick the fixture folder, albums appear while scanning, search
      finds a track by an accented and a Japanese title, play from the album page
- [ ] perf: scroll 50,000 rows at 60 fps (frame time p95 under 16.7 ms) and search
      keystroke to results under 50 ms on the 20,000-track generated library
- [ ] O1 tour screenshots for every view; baselines added
```

### B11 · Commands, keys and palette

Wave 2 · Depends on: B02 · Owns: `src/shared/commands/`, `src/renderer/face/` (handler migration only), `src/renderer/keys/`, `src/renderer/palette/`, `locales/en/commands.json`
Read first: `CLAUDE.md`, handoff B02, `src/contracts/commands.js`, the face's input handling.

```markdown
Goal: every action in the player is a named command with a changeable shortcut.
- Move every face action (play, skip, EQ presets 1-9, bypass, mono, effects, search,
  view switches, volume, seek) into commands with id, label key, icon and default keys.
  Buttons, menus and keys only call commands.run().
- Key bindings: keys.json in userData; physical-key matching as the digit handling does
  today; editor in Settings > Keys with conflict warnings, reset one, reset all.
- Command palette on Ctrl+K: fuzzy search over commands, settings, albums, artists,
  tracks (through the library contract); recent items first.
- Global hotkeys (optional, off by default) through electron globalShortcut via IPC.
- Turn the check:rules handler warning into an error for src/renderer/face/ and keys.
Done when:
- [ ] check:rules: no addEventListener in face/ runs an action directly
- [ ] e2e: rebinding play to another key works and survives restart; conflict shown
- [ ] e2e: Ctrl+K, type part of an album name, Enter plays it
```

### B12 · Loudness and clipping

Wave 3 · Depends on: B09, B07, B05 · Owns: `src/renderer/engine/loudness/`, `src/main/library/scan-r128/`, `locales/en/loudness.json`, `src/shared/settings/schema/loudness.js`
Read first: `CLAUDE.md`, handoffs B07 and B09, `src/shared/dsp/` README.

```markdown
Goal: steady volume between albums and no clipping.
- ReplayGain from tags (all formats, from B05's tag model); modes off, track, album, auto;
  preamp for tagged and untagged.
- Background R128 scan for tracks without tags (FFmpeg ebur128 or the B07 meter over
  decoded PCM, whichever is faster on CI; record it), stored in the library; write tags
  to files only when the user asks.
- Automatic headroom from EQ and trim boosts; the B07 true-peak limiter as the last stage
  in an AudioWorklet (can be turned off); clip indicator on the meters; stages() updated.
Done when:
- [ ] L3 loudness suite: the -23, -14 and -9 LUFS fixtures play within 0.5 LU of each
      other in track mode; album mode keeps the in-album difference
- [ ] L3: with every EQ preset at full boost on the hot fixture, output never exceeds
      -1 dBTP and the clip indicator never lights
```

### B13 · Lyrics panel and sources

Wave 3 · Depends on: B09, B06, B05 · Owns: `src/renderer/lyrics/`, `src/main/lyrics/`, `locales/en/lyrics.json`, `src/shared/settings/schema/lyrics.js`
Read first: `CLAUDE.md`, handoffs B06 and B09, roadmap "How the lyrics view behaves".

```markdown
Goal: beautiful synced lyrics that never drift.
- Sources in order: embedded synced, sidecar .lrc, the app's lyrics store
  (<userData>/lyrics/), embedded plain. State badge: Synced, Not synced, Loading, No lyrics.
- Panel exactly as the roadmap describes: active line from engine.clock(), about one third
  down, next lines readable, word fill for enhanced LRC, pulsing dots in gaps over 5 s,
  click or Enter on a line seeks, manual scroll pauses following with "Back to now"
  (resume after 4 s), reduced motion jumps, RTL and mixed scripts, translation lines
  toggle, singer alignment.
- Per-track offset slider saved with the lyrics.
- Rendering cost: only visible lines exist; updates via requestAnimationFrame only while
  visible and playing.
Done when:
- [ ] e2e: with the enhanced .lrc fixture, after seek, pause and 0.5x/2x speed the
      highlighted line (read from window.__stack.state()) matches the line picker
- [ ] O1 screenshots of every state in light and dark; reduced motion verified
- [ ] idle cost: no animation frames while paused (perf)
```

### B14 · Languages and custom labels

Wave 3 · Depends on: B10, B11 · Owns: `src/shared/i18n/`, `locales/` (all languages), `src/renderer/face/` (strings only), `src/renderer/labels/`, `tools/rules/` (string rule)
Read first: `CLAUDE.md`, handoffs B10 and B11, `src/contracts/i18n.js`.

```markdown
Goal: every visible word can be translated or renamed.
- Full ICU message format (plurals, select, numbers, durations) with a small bundled
  library; language picker that switches without restart.
- Extract every remaining hard-coded string (mostly the face, about 270) into
  locales/en/<area>.json.
- Romanian as the second language (all namespaces); a pseudo-locale (accented, 40 %
  longer) for tests.
- labels.json personal overlay: right-click any label or button > Rename; reset per label.
- RTL layout mirroring; fonts with wide script coverage, VT323 kept for the rack with a
  fallback for missing glyphs.
- Make the check:rules string rule an error across src/renderer/.
Done when:
- [ ] check:rules passes with the string rule as an error (G4)
- [ ] O1 tour in the pseudo-locale shows no clipped or untranslated text (overflow check
      in the scenario measures every labelled element)
- [ ] e2e: rename a button, restart, switch language: the rename persists
```

### B15 · AI lyrics workflow, LRC import, tap-to-sync

Wave 4 · Depends on: B13, B14 · Owns: `src/renderer/lyrics-tools/`, `src/main/lyrics-tools/`, `locales/*/lyricstools.json`
Read first: `CLAUDE.md`, handoffs B06 and B13, roadmap "The AI prompt workflow".

```markdown
Goal: synced lyrics for a whole album in minutes, offline.
- "Get lyrics with an AI" for a selection or everything missing lyrics: shows the batch,
  Copy prompt (B06 builder), the "where to find" mode, Paste reply, and the review screen
  (synced, unsynced, instrumental, not found, problems) with preview playback, offset
  slider and Save (next to the music or in the app's lyrics folder, by setting).
- Import a folder of .lrc files (for example from LRCGET), matched by B06's matcher,
  with a review list.
- Tap-to-sync editor: paste plain lyrics, play, press a key per line, nudge with arrows,
  preview, save as .lrc; word-level tapping optional.
- Pasted text is untrusted: parse only, render as text, never as HTML.
Done when:
- [ ] e2e: a fixture album, a fixture AI reply with one refusal and one bad timestamp:
      review shows the right statuses, Save writes valid .lrc files, the panel shows them
- [ ] e2e: tap-to-sync of a 10-line fixture produces timestamps within 50 ms of the taps
- [ ] a scripted end-to-end run of the G5 flow takes under 5 minutes of simulated user time
```

### B16 · Playlists, smart playlists, ratings, history

Wave 4 · Depends on: B10, B14 · Owns: `src/renderer/playlists/`, `src/main/library/playlists/`, `src/shared/smart-rules/`, `src/renderer/stats/`, `locales/*/playlists.json`
Read first: `CLAUDE.md`, handoffs B05 and B10, roadmap prompt 13.

```markdown
Goal: organize and rediscover music.
- Playlists with folders; import and export .m3u8 with relative paths; save queue as
  playlist.
- Smart playlists: rule builder (field, operator, value; all or any; limit; sort), live
  updating; rules evaluated as SQL built by a pure, tested translator.
- Ratings 1-5 with halves next to the heart; pinned items at the top of the sidebar.
- Shuffle modes: no-repeat, album shuffle, rating-weighted, albums together; sleep timer
  (minutes or end of album) with fade; stop after current; resume position per long track.
- Local listening log, ListenBrainz-style JSON export; offline year-in-review page.
Done when:
- [ ] e2e: "rated 4+, not played in 90 days" updates while playing
- [ ] .m3u8 round trip with relative paths and non-ASCII names on both systems (CI)
```

### B17 · Parametric EQ, AutoEq, device profiles

Wave 4 · Depends on: B12, B07 · Owns: `src/renderer/eq/`, `src/renderer/engine/eq/`, `locales/*/eq.json`, `src/shared/settings/schema/eq.js`
Read first: `CLAUDE.md`, handoffs B07, B09, B12.

```markdown
Goal: an EQ audiophiles respect, keeping the fun knobs.
- Parametric engine up to 20 bands on the B07 designs; the 8-knob graphic EQ becomes a
  view of it; curve editor with drag handles.
- AutoEq ParametricEQ.txt import by paste or drop, including preamp; automatic preamp.
- Profiles per output device, switched automatically; per-album or per-genre override.
- A/B compare with level matching; crossfeed, channel swap, polarity invert.
- Each stage reported in stages() with active/bypassed and whether it breaks bit-perfect.
Done when:
- [ ] L4 dsp suite: measured sweep response through the real engine matches the B07
      curve within 0.2 dB from 20 Hz to 20 kHz for three AutoEq files
- [ ] L4: with EQ bypassed, output null-tests against the decoded input
```

### B18 · Theme engine, textures and editor

Wave 4 · Depends on: B11, B14 · Owns: `src/shared/theme/`, `src/renderer/theme/`, `themes/`, `src/renderer/face/` (colour and size routing only), `locales/*/theme.json`
Read first: `CLAUDE.md`, handoffs B02, B11, B14, roadmap "Themes and textures".

```markdown
Goal: themes as safe, shareable data.
- About 60 design tokens; route every colour, font and size in the face and the DOM
  through them. palette.js album colour becomes a theme option (off, accents, full,
  blurred art background).
- Textures per surface: colour, gradient, tiled image, or generated from a seed (brushed
  metal, wood, paper, felt, carbon, film grain, CRT) with opacity and blend; generated
  textures cached as bitmaps.
- .stacktheme = zip of theme.json + images; strict JSON schema validation; no scripts,
  no URLs; size limit; import by drop or open-with.
- Theme editor with live preview, contrast warnings at 4.5:1, undo, export.
- Starter themes (original designs): Holytron Rack (pixel parity with B02 baselines),
  Studio Dark, Paper Light, Turntable Lounge, Cassette Deck, Glass, Phosphor Terminal,
  Sixteen Colours, plus High Contrast.
Done when:
- [ ] O1 tour in every starter theme; Holytron Rack matches the B02 baselines within the
      diff threshold
- [ ] export then import round-trips byte-identical theme.json; a theme with a script or
      URL is rejected with a clear message
- [ ] switching theme re-skins everything within 100 ms, no reload
```

### B19 · Layout engine and button edit mode

Wave 5 · Depends on: B18, B11, B14 · Owns: `src/shared/layout/`, `src/renderer/layout/`, `src/renderer/face/` (component split), `src/renderer/editmode/`, `locales/*/layout.json`
Read first: `CLAUDE.md`, handoffs B11, B14, B18, roadmap "Customization system".

```markdown
Goal: users decide where everything goes and what every button does.
- Layout model (pure): panels (transport, art, lyrics, queue, library, EQ, meters,
  spectrum, waveform, now playing) in splits and tabs; layout.json; panel component
  contract (mount into a rect, resize, dispose) that B21 will also use.
- Split the canvas face into components that draw into a given rect.
- Toolbars of buttons pointing at commands; edit mode (wrench): drag, resize, hide, shape,
  fill, texture, icon, label (through labels.json), primary and right-click command,
  short command sequences; undo, redo, reset one, reset all; tray of hidden buttons and
  commands without a button.
- Presets: Hi-Fi Rack (today's face, pixel parity), Minimal, Lyrics First, Library
  Manager, Turntable, Cassette Deck, Pocket, Big Screen. Profiles bundle theme + layout
  + keys.
Done when:
- [ ] Hi-Fi Rack preset matches the B02 baselines (G6)
- [ ] e2e: move the play button to another toolbar, relabel it, point it at "next",
      restart, then Reset brings the original back
- [ ] O1 tour of every preset at 1280x720 and 1920x1080 and 150 % UI scale
```

### B20 · Native output and signal path

Wave 5 · Depends on: B08 decision, B09, B17 · Owns: `native/` (or `sidecar/`), `src/main/output/`, `src/renderer/signalpath/`, CI native build steps, `locales/*/output.json`
Read first: `CLAUDE.md`, `docs/decisions/*native-output*`, handoffs B09, B17.

```markdown
Goal: bit-perfect playback and an honest signal path.
- Build the backend chosen in B08 behind a setting: Shared (Web Audio), Exclusive,
  Bit-perfect (no DSP, volume at 100 % or hardware volume).
- Gapless and the queue work the same in every mode.
- One-click exclusive toggle that releases the device at once; recover after sleep and
  unplug; fall back to Shared with a message when exclusive fails.
- Signal path panel from stages(): every step from file to device, green when
  bit-perfect, amber when processed, with the reason per stage.
- CI builds the native part for Windows and Linux; packaging size noted in the handoff.
Done when:
- [ ] L5 on Linux CI: a 24/96 and a 16/44.1 file reach the loopback device bit-identical
      (hash match) in Bit-perfect mode
- [ ] the panel turns amber with the stage named when any DSP is switched on
- [ ] V3 on Teo's PC confirms WASAPI exclusive (tracked as the G7 human step)
```

### B21 · Now playing, visuals, mini player

Wave 6 · Depends on: B19, B13 · Owns: `src/renderer/nowplaying/`, `src/renderer/visuals/`, `src/renderer/mini/`, `electron/` (mini window only), `locales/*/nowplaying.json`
Read first: `CLAUDE.md`, handoffs B13, B19.

```markdown
Goal: a now-playing experience worth leaving on screen.
- Now Playing panel and full-screen Theater mode: art, title, artist, album, format
  badge, lyrics beside or under, queue one click away.
- Disc styles from the theme: CD (today's), vinyl with tonearm, cassette reels, none.
- Visualizers: keep mirrored, bargraph, scope; add spectrogram, circular, particles,
  bars over art; themed; pausable; reduced-motion aware; zero cost when hidden.
- Mini player windows S, M, L (from the old HUD) with always-on-top and a lyric strip.
Done when:
- [ ] perf: each visual at 60 fps on CI's software renderer at 1280x720 or reports why;
      CPU near zero when hidden
- [ ] O1 tour of every visual and disc style
```

### B22 · Accessibility

Wave 6 · Depends on: B19 · Owns: `src/renderer/a11y/`, focus and ARIA attributes across `src/renderer/` (additive), `test/e2e/a11y/`
Read first: `CLAUDE.md`, handoffs B19, roadmap prompt 15.

```markdown
Goal: usable by keyboard, screen reader and low-vision users.
- Mirror every canvas control with an accessible DOM element (role, name, value, state),
  kept in sync with the layout; logical Tab order; visible focus ring in every theme.
- UI scale 75-200 %; minimum 24 px targets; meters not relying on red and green alone.
- Polite announcements on track change; never per lyric line.
- Automated: axe-core run in the O1 tour for every view; keyboard-only e2e of the full
  session (open folder, find album, play, change EQ, read lyrics).
Done when:
- [ ] axe: no serious or critical violations in any view
- [ ] keyboard-only e2e passes; V3 includes an NVDA pass on Teo's PC (human step)
```

### B23 · Performance budgets

Wave 7 · Depends on: everything before · Owns: `tools/perf/`, fixes anywhere with a note per fix
Read first: `CLAUDE.md`, the latest O3 report, roadmap "Speed targets".

```markdown
Goal: speed that cannot silently regress.
- Turn every budget into a CI check on the release build (cold start, play latency, next
  track gap, seek, search at 20,000 tracks, scroll frame time, import throughput, idle CPU,
  memory while playing). Thresholds from the roadmap with 20 % CI tolerance.
- Profile and fix what misses; each fix is its own commit naming the budget.
Done when:
- [ ] all perf checks pass in CI on both systems, three runs in a row
```

### B24 · Release

Wave 7 · Depends on: B23 · Owns: `electron-builder.yml`, `build/`, `src/renderer/about/`, `src/renderer/help/`, release CI
Read first: `CLAUDE.md`, handoffs B01, B23.

```markdown
Goal: anyone can download and use it.
- Windows: NSIS installer and portable zip, file associations, taskbar thumbnail buttons,
  tray. Linux: AppImage, deb, Flatpak manifest; .desktop, MIME types, icon; MPRIS
  confirmed with playerctl in CI.
- About page with version and licences of bundled libraries (FFmpeg LGPL notice and
  source offer included); offline help page.
- Release workflow on tags v*: builds, checksums, draft GitHub release (not published).
Done when:
- [ ] CI installs and uninstalls the deb and the NSIS installer silently, launching the
      app in between with the smoke scenario
- [ ] V3 on Teo's PC with the installer (human step)
```

### B25 · Online lyrics lookup (optional, not scheduled)

Only if Teo says yes. Breaks the offline rule, so it is opt-in.

```markdown
Goal: a "Look up lyrics online once" button for the selected songs, using the open LRCLIB
API, off by default and clearly labelled as going online.
- Settings > Lyrics > "Allow online lookup" (off). When off, the button is hidden and the
  network block stays total. When on, only lrclib.net is allowed, only on the user's press.
- Match by artist, title, album and duration within 3 s; results go through the B15
  review screen; nothing saved without the user pressing Save.
Done when:
- [ ] with the setting off, the no-network check still passes
- [ ] with it on, a mocked LRCLIB server test covers found, not found and timeout
```

### B26 · Depth and delight backlog

Wave 6, split by the coordinator into one small thread per item, each with the preamble and the roadmap row as the prompt: duplicate finder; CUE sheets; batch tag editor writing real tags with undo; cover art manager; speed with pitch kept; quick skip; command sequences on buttons; car or big-screen mode; theme schedule and rules; fonts per role; interface sounds; classic `.wsz` skin import; community themes folder; liner notes; record shop shelf; birthday mode; the game discs easter egg; on-this-day; spectrogram view; LUFS and DR meters; goniometer. Each one: owned folder, a unit test, an O1 screenshot, a handoff.

---

## 6. Verify prompts

### V1 · Pull request review (fresh thread, per PR)

```markdown
Review PR #<n> in stack-player against its prompt <id> in docs/build-playbook.md.
Read: the PR description, the diff (gh api repos/Teodor-Popa-Ghiorghici/stack-player/pulls/<n>/files),
CLAUDE.md, and the prompt. Do not read unrelated code.
1. Check out the branch, run tools/setup-cloud.sh if needed, run npm run verify and the
   suites the prompt names. Record each command and result.
2. Run /code-review high on the branch for correctness bugs.
3. Audit the acceptance list item by item: is each one proven by a command or artifact?
4. Rules: owned paths only (list any file outside them), no network, commands and t()
   used, files under 300 lines, tests beside new pure modules, handoff written.
5. If UI changed: npm run observe -- tour and open only the contact sheet.
   If audio changed: npm run listen -- <relevant suites>.
Reply with a verdict first: "merge", "merge after small fixes" (list them; you may push
fixes of under 20 lines yourself as a separate commit), or "send back" (list blocking
issues with file:line). Post the same verdict as a PR comment.
```

### V2 · Phase gate check (on main, end of each wave)

```markdown
Check gate <G#> of docs/build-playbook.md on the latest main of stack-player.
1. Fresh clone, tools/setup-cloud.sh, npm ci, npm run fixtures -- --tracks 20000.
2. Run npm run verify, npm run e2e, npm run observe -- tour, npm run listen (all suites),
   npm run perf. Collect artifacts/.
3. For each gate criterion in the playbook's wave table and each merged prompt's
   acceptance list, mark pass, fail or pending with the evidence.
4. Confirm the latest CI run on main is green on Windows and Linux.
Write docs/gates/<G#>-<date>.md (one table, max 60 lines) in a small PR, and reply with:
gate passed or not, the failing items, and the contact sheet attached.
```

### V3 · Windows check on Teo's PC (Remote Control, human in the loop)

```markdown
On Teo's PC, in the stack-player folder: git pull, npm ci, npm run dist:win, install the
built NSIS installer (ask Teo before installing), then:
1. Launch, pick a folder Teo names, play an album; take screenshots of each view.
2. List output devices; switch device; if B20 is merged, toggle Exclusive and Bit-perfect
   and record what the signal path panel shows.
3. Run the listen suites against the real device with the tap (npm run listen -- decode
   gapless loudness) and record results.
4. Ask Teo to do the L6 ears checklist and report back.
5. Check the Windows media overlay and taskbar buttons react.
Report a short table of results with screenshots; never upload Teo's music anywhere.
```

### V4 · Regression sweep (after each gate)

```markdown
On the latest main: run every suite (verify, e2e, observe tour with baselines, listen all,
perf). Compare with the previous gate report in docs/gates/. List anything that got
worse (test, screenshot diff, audio metric, budget) with the commit that changed it
(git bisect with the failing command when the cause is unclear, at most 8 steps).
Open one issue per regression with the evidence, then reply with the list.
```

---

## 7. Observe prompts

### O1 · Screenshot tour

```markdown
Run npm run observe -- tour on <branch or main> with the fixture library, in
<theme(s)>, <locale(s)>, at 1280x720 and 1920x1080. Open only the contact sheet.
Report: views that look broken (clipped text, overlaps, empty panels, wrong theme
colours), console errors, and the pixel-diff list against test/baselines/.
If a change is intended, say which baselines to update; do not update them yourself
unless the prompt you are running owns that view.
```

### O2 · Live debug of a reported problem

```markdown
Problem: <Teo's description>. Reproduce it with a scenario in tools/observe/scenarios/
(debug-<slug>.mjs) using STACK_LOG=debug. Collect console.jsonl, main.log, ipc.jsonl,
and a screenshot at the moment it goes wrong. Find the cause from the logs first; read
code only along the stack trace or the IPC calls involved. Write a failing test (unit if
possible, e2e if not), fix, show the test passing, and keep the scenario as a regression
check. Reply with cause, fix and evidence in under 10 lines.
```

### O3 · Performance probe

```markdown
On <branch or main>, generate the 20,000-track library, then run npm run perf three
times and take the median. Report the budget table (value, budget, pass/fail) and, for
each failure, a CPU profile (Electron --cpu-prof or Performance panel trace via CDP)
summarized as the three hottest functions with file:line. Do not fix anything unless the
prompt you are running owns that code.
```

---

## 8. Listen prompts

All listen prompts use generated fixtures and the output tap; numbers decide, not ears, except L6.

### L1 · Decode fidelity

```markdown
npm run listen -- decode. For every fixture format and rate: decode through the app's
decode path and through the reference (ffmpeg to float WAV directly); null-test them.
Lossless must be below -140 dBFS residual; lossy must match the reference decoder within
-90 dBFS. Also check reported sample rate, bit depth and channels against the file.
Report a table per format; for failures, save the residual WAV and its spectrum PNG.
```

### L2 · Gapless and transitions

```markdown
npm run listen -- gapless. Play the gapless set of every format as an album in order with
crossfade on (it must switch itself off), record with the tap, and compare the joins to
the continuous reference: no click (max sample-delta outlier), no gap (no silence run
over 1 sample at the join), residual under -90 dBFS around each join. Then test fixed
crossfade 2 s and smart crossfade on the silence-edged tracks: the overlap starts where
the tail fade begins (within 50 ms) and the summed level never jumps more than 1 dB.
Report per format and mode.
```

### L3 · Loudness and clipping

```markdown
npm run listen -- loudness. Measure integrated LUFS of each loudness fixture at the
output in modes off, track, album, auto. Track mode: all within 0.5 LU of the target.
Album mode: in-album differences kept within 0.2 LU. Then play the hot track with every
EQ preset at full boost: true peak at the output never above -1 dBTP, limiter gain
reduction reported, clip indicator off. Report the table.
```

### L4 · DSP response

```markdown
npm run listen -- dsp. Play the log sweep through the engine with: EQ bypassed (null test
against input, must be bit-identical with volume at 100 %), each graphic EQ preset, three
AutoEq profiles, crossfeed levels, width, mono, balance, polarity invert, channel swap.
Compare measured magnitude response to the src/shared/dsp prediction within 0.2 dB from
20 Hz to 20 kHz. Effects that are not linear filters (rooms, surface noise) are checked
for level (no more than +0.5 dB RMS) and for being fully off when bypassed.
```

### L5 · Bit-perfect and devices

```markdown
npm run listen -- bitperfect. Linux CI: load snd-aloop, play 16/44.1, 24/96 and 24/192
fixtures in Bit-perfect mode to the loopback, capture the other end, compare hashes of
the PCM. Then switch on one DSP stage and confirm the hash changes and the signal path
panel turns amber naming that stage. On Teo's PC (V3), repeat with WASAPI exclusive using
a loopback capture if available, or confirm through the device's own rate display and the
panel, and record the device name and format.
```

### L6 · Teo's ears (human, about 10 minutes)

A checklist the coordinator sends Teo after G3, G7 and before release:

1. Play a live album you know (one with no silence between songs). Do the joins sound seamless?
2. Play a quiet album, then a loud one, with ReplayGain on Album. Did you reach for the volume?
3. Turn the EQ bass to full on a bass-heavy song. Any crackle or distortion?
4. Seek around quickly in a long song. Any pop or stutter?
5. Pause for a minute, then play. Does it start instantly and cleanly?
6. With lyrics on, does the highlighted line match the singing, after seeking too?
7. Switch output device while playing (headphones and speakers). Does sound follow without a glitch longer than a moment?
8. Anything that sounded worse than the old Stack inside TempleOS?

---

## 9. Starting order (for the coordinator)

1. **Now**: Teo confirms the repository (decision card in this thread). Then launch **B00** alone.
2. **When B00 is merged**: launch the eight wave-1 threads at once: **B01, B02, B03, B04, B05, B06, B07, B08**. The four pure or tool prompts (B03, B04, B06, B07) are the safest and finish first; B02 is the longest.
3. **When B01 and B02 are merged**: run **V2 for G1** and let Teo try `npm start` in `stack-player/`.
4. Wave 2 (**B09, B10, B11**) starts as each one's dependencies merge, without waiting for the whole of wave 1 (B10 needs B05; B09 needs B04).
5. From then on, follow the wave table; run **V1** on every ready PR and **V2 + V4** at every gate.

Expected size: 27 build prompts (B00 to B26, with B25 optional and B26 split), about 8 gates, and 4 verify, 3 observe and 6 listen prompts reused throughout.
