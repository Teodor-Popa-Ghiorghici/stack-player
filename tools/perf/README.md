# tools/perf: the speed budgets (B23)

`npm run perf [-- --runs 3 --strict --idle 8 --only play|scale]` launches the app (the packaged one when
`STACK_EXE` is set), runs every probe and prints one table. CI runs it on the packaged app, three runs in a row.

| Budget | Probe | Where |
| --- | --- | --- |
| Cold start | process creation to `stack:ready` (Playwright's attach time is not counted) | probes.mjs |
| Play to first audio, seek | engine events, p95 of 10 warm tries, device output latency included | probes.mjs |
| Next track gap | the output tap records a skip; longest digital silence | probes.mjs |
| Search, scroll, import | 20,000 generated tracks through the app's own commands | probes-scale.mjs |
| Idle CPU | paused, worst of face, lyrics layout, library | probes-cpu.mjs |
| CPU while playing | face, and lyrics layout (added by B23, ADR 010) | probes-cpu.mjs |
| Memory while playing | private memory of the whole process tree, decoders included | lib/procs.mjs |

A probe passes inside its budget, is **tolerated** up to 20 % over (CI runners are noisy) and **fails** beyond.
`--strict` also fails a probe that could not measure (`n/a`): a check that silently stops measuring is a hole.
Output: `artifacts/perf/<run>/perf.json` and `table.md` (`run-N/` with `--runs N`).

Material is generated once into `artifacts/perf-material/` (gitignored): three 30 s FLACs written without an
encoder (`lib/flacwrite.mjs`, verbatim subframes, with a seek table), one `.lrc`, and the 20,000-file library.

Unit tests: `node --test "tools/perf/lib/*.test.mjs"` (thresholds, process tree maths, the FLAC writer).
