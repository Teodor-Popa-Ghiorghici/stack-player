# The Stack · stack-player

A standalone, offline music player for Windows and Linux: deep customization (buttons,
labels, languages, themes, layouts), synced lyrics, audiophile playback, fast flow. Electron
44 + plain ES modules with JSDoc types, no bundler. Product: `docs/roadmap.md`. Build plan,
prompts and waves: `docs/build-playbook.md`. It grew out of the "Holytron" gift project's
`apps/hifi/`; **never read that project's root CLAUDE.md** (170 KB).

## Layout

```
electron/            main process only: main, preload.cjs, protocol, resolve, offline, log, paths
  ipc/<area>.js      one file per area; register it in ipc/index.js (one line, at the end)
src/
  contracts/         JSDoc types + working stubs/fakes every area codes against (see README)
  shared/<area>/     PURE modules: no DOM, no Node APIs; *.test.js beside each file
  shared/settings/schema/<area>.js   your area's settings defaults + migrations
  main/<area>/       Node-side services (settings store, later library db, ffmpeg decode)
  renderer/          index.html, app.js (composition root), one folder per area
locales/<lang>/<area>.json   one file per area
themes/              starter themes (B18)
tools/               rules/, fixtures/, observe/, listen/, perf/, setup-cloud.sh
tests/e2e/           Playwright _electron specs, run by node:test
docs/decisions/      one short ADR per decision     docs/handoff/<prompt-id>.md  one per prompt
fixtures/ artifacts/ dist/   generated, gitignored
```

## Rules

- **Offline always.** No network request, no account, no telemetry. Enforced by CSP, a
  session request filter and Chromium switches (docs/decisions/004). Build scripts may
  download pinned, checksummed tools.
- **Own your paths.** Write only inside the paths your prompt owns. Shared files
  (package.json, CI, CLAUDE.md, electron/ipc/index.js, src/contracts/,
  src/shared/settings/schema/index.js, src/renderer/app.js) take additive edits only:
  add lines at the end, never reorder or reformat.
- **Every user action is a command** (`src/contracts/commands.js`), id `area.name`.
  UI event handlers only call `ctx.commands.run(id)`.
- **Every visible word comes from `t('area:key')`**, from `locales/<lang>/<area>.json`.
- **Every setting is declared** in `src/shared/settings/schema/<area>.js` with defaults and
  versioned migrations; read with `settings.get('area.key')`.
- **Logic is pure** in `src/shared/` with `*.test.js` beside it. The UI layer stays thin.
- **Files stay under 300 lines.** Split into siblings. Comments say why, not what.
- **Contracts:** optional fields may be added in any PR; a breaking change needs its own small
  PR merged first.
- **Speed budgets:** action feedback < 100 ms, play < 150 ms, idle CPU < 1 %.
- **Frozen identity:** appId `com.thestack.player`, productName `The Stack`, origin
  `stack://app/` (docs/decisions/001). Never change them.
- No subagents unless your prompt allows it. Fixtures are generated, never real music.

## Commands

```
bash tools/setup-cloud.sh      cloud session setup (ffmpeg, xvfb, Electron libs, npm ci)
npm start                      run the app
npm run verify                 typecheck + check:rules + all unit tests (run before finishing)
node --test src/shared/lyrics/ run only what you touched while working
xvfb-run -a npm run e2e        end-to-end specs (Linux needs xvfb-run; Windows runs bare)
STACK_EXE=dist/linux-unpacked/the-stack xvfb-run -a npm run e2e   same, packaged app
npm run pack                   unpacked app in dist/       npm run dist  installers
npm run fixtures               generate fixtures/ (fake library JSON; later tones, tags)
npm run observe | listen | perf   suites from B03 / B04 / B23
```

## Environment variables

| Var | Effect |
| --- | --- |
| `STACK_USER_DATA` | profile folder (tests); also disables the single-instance lock |
| `STACK_TEST=1` | renderer installs `window.__stack` (src/contracts/testhook.js) |
| `STACK_LOG=debug\|info\|warn` | log level (default info) |
| `STACK_LOG_FILE` | extra JSON-lines log file; e2e specs read it |
| `STACK_EXE` | e2e runs against this packaged binary |
| `STACK_AUDIO_SINK=none` | null audio output (cloud, CI) |
| `STACK_RULES_STRICT=1` | rule warnings become errors (from gate G4) |
| `STACK_SINGLE_INSTANCE=1` | keep the single-instance lock even with STACK_USER_DATA (B01 specs) |
| `STACK_OUT` | the stack-out binary to use (B20; default: packaged, else native/stack-out cargo build) |
| `STACK_OUT_HOME` | HOME for stack-out only (B20 listen: an .asoundrc with the ALSA `file` tap) |
| `STACK_OUT_PACED=1` | stack-out plays a clockless device at real time (tests only) |

Logs: `<userData>/logs/stack.log`, one JSON object per line `{t, lvl, src, msg, ...}`;
renderer console and uncaught errors are forwarded with `src: "renderer"`.

## Workflow (every prompt)

1. Read this file, then only the files your prompt names, then `docs/handoff/` of the prompts
   it depends on.
2. Branch `sp/<prompt-id>-<slug>` from main. Plan (15 lines max) in a draft PR.
3. Small commits, push often. Narrow tests while working; `npm run verify` and your named
   suites before finishing.
4. Finish with `docs/handoff/<prompt-id>.md` (40 lines max) and your area's README.md; mark
   the PR ready only when every acceptance item has evidence. PRs merge only on Teo's yes.

Note (B26): `src/renderer/app.js` is at its 300-line budget; new areas mount in `src/renderer/app2.js`
(`mountMore`), one block each, added at the end.
