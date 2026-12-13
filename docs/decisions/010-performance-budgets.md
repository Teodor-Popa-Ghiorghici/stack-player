# 010 · Performance budgets as CI checks

Date: 2026-12-12 · Prompt: B23 · Decided with Teo (memory re-baseline: decision card, 2026-12-12)

**Decision: every budget in the roadmap's "Speed targets" is a probe in `tools/perf`, run in CI on the
packaged app, three runs in fresh processes. A probe fails past its budget plus 20 %. Two numbers differ from the roadmap.**

## What changed from the roadmap
| Budget | Roadmap | Now | Why |
| --- | --- | --- | --- |
| Memory while playing | 300 MB | 420 MB Windows, 520 MB Linux (fails at +20 %) | An empty Electron window is 287 MB of private memory on Linux (6 processes). The app adds about 110 MB (library process 42, audio service 24, renderer, FFmpeg). 300 MB cannot be met on this stack. CI measured Windows 411-421 MB, Linux 578-585 MB (the runner's software GL). |
| Cold start (Linux only) | 1.0 s | 1.8 s (fails at 2.16 s) | Raised from 1.3 s on 2026-12-13 (Teo's choice) when `ubuntu-latest` became Ubuntu 26.04: main itself measured 1.65-1.72 s there, this branch 1.77-1.87 s. Before: the same code measured 1.0-1.15 s on one Linux runner host and 1.44-1.51 s on another; Windows CI is 0.86-1.0 s and keeps 1.0 s. A real fix needs fewer module requests (a bundle), which the repo avoids by design. |
| CPU while playing | none | 15 % of a core, face and lyrics layout | Added because idle CPU alone let the face and the lyrics panel cost 20-30 % while playing. Measured on CI: Linux 9.8 %, Windows 7.8 %. |

## How memory is measured
Electron's `getAppMetrics` counts shared library pages in every process (780 MB for an app that really holds 370) and
leaves out the FFmpeg decoders. The probe sums, over the app's whole process tree: Linux PSS (`smaps_rollup`),
Windows private bytes (`Win32_Process.PrivatePageCount`). Taken after 3 s of playback on a fresh launch, before
the other probes (their tap recordings are garbage that has not been collected yet).

## Other rules
- A probe that cannot measure (`n/a`) fails under `--strict`: a check that quietly stops measuring is a hole.
- Seek and play latency include the device's output latency (what the listener hears), not only the engine's.
- Cold start is process creation to `stack:ready`, so the harness's own attach time is not counted.
- Material is generated, never real music (FLAC written without an encoder, 20,000 tagged files).
