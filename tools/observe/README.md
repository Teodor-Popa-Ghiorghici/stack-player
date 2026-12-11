# tools/observe · see the app without a human

`npm run observe -- <scenario>` launches the app headless (Playwright `_electron`, temp
profile, `STACK_TEST=1`, `STACK_AUDIO_SINK=none`), runs a scenario and writes
`artifacts/observe/<scenario>-<time>/`: `<shot>.png`, `contact-sheet.png` (open this one),
`report.md` (verdict + one line per step), `console.jsonl`, `main.log`, `ipc.jsonl`
(`ipc:*` log lines; run with `STACK_LOG=debug` to get them), `perf.json`, `diff/`.
Linux needs `xvfb-run -a`; `STACK_EXE=<binary>` observes a packaged build.

Scenarios: `tour` (home, then every `view.*`/`dialog.*` command that exists), `smoke`
(open, play, pause, seek, next, quit), or any `.mjs`/`.json` file. Steps, one key each:
`command` (id or list of candidate ids; the first registered runs; `args`), `click`
(data-testid), `key` ("Control+K"), `wait` (`{path, equals|not|gt}` on `__stack.state()`,
or a function in .mjs), `screenshot` (name), `sleep` (ms), `evaluate` (page expression),
`quit`. Add `optional: true` to skip instead of fail when a command or test id is absent;
`timeout` (ms) for wait/click/quit. Debug repros go in `scenarios/debug-<slug>.mjs` (O2).

Options: `--library <folder>` (opened as a launch argument), `--set app.lang=de` (pre-seeds
settings; repeatable), `--size 1920x1080` (default 1280x720), `--out <dir>`,
`--baselines <dir>`, `--update-baselines`, `--threshold 0.001`, `--known <file>`,
`--no-sheet`.

A run fails on a failing step, any console error, uncaught exception or error-level app
log line not matched in `known.json` (`[{"pattern", "reason", "regex"?}]`, reason
required), or a screenshot that differs from `tests/baselines/<platform>/<scenario>/`
by more than the threshold (pixels moving more than 16/255). Missing baselines are
reported as `new`, not failures; baselines are per platform because fonts differ.

`npm run perf [-- --library <folder>] [--idle 10] [--strict]` (tools/perf/) prints the
budget table vs the roadmap and writes `artifacts/perf/<time>/perf.json`. Probes that
need areas not built yet report `n/a` with the prompt that brings them.

Unit tests: `node --test tools/observe/lib/*.test.mjs tools/perf/lib/*.test.mjs`.
End to end: `xvfb-run -a node --test tests/e2e/observe.e2e.mjs`.
