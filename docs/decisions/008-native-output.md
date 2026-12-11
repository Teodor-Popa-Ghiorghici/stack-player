# 008 · Native output: a Rust sidecar for exclusive, bit-perfect playback

Date: 2026-12-11 · Prompt: B08 (spike) · Feeds: B20

**Decision: option A, a small Rust sidecar process (`stack-out`), using the `alsa` crate
(hw: devices) on Linux and the `wasapi` crate (exclusive, event driven) on Windows. Not cpal.
Web Audio stays as the Shared mode and carries all DSP.**

| | A. Rust sidecar | B. napi-rs addon | C. Web Audio only |
| --- | --- | --- | --- |
| Exclusive / bit-perfect | yes (proven on Linux, see below) | yes, same libraries | no: Chromium mixes in shared mode, float32, resamples to the context rate |
| Play latency | spawn to first device write 7 to 12 ms measured; device buffer 200 ms ALSA, about 2 periods (6 to 20 ms) WASAPI | about the same | today's |
| Gapless | same format: device stays open, next track's PCM joins the queue (1 open for 2 tracks, hash proves no inserted samples); format change: drain and reopen (an audible gap is unavoidable in exclusive mode) | same | yes (Web Audio scheduling) |
| Device lost, unplug | write error becomes a `device-lost` event; app reopens or falls back to Shared with a message | same, but a hung driver call blocks Electron main | handled by Chromium |
| Device switch | stop (`X`), restart the sidecar on the new device (spawn under 15 ms) and resend PCM from the current position | same, reopen in-process | `setSinkId` |
| Sleep / wake | ALSA: `try_recover` handles suspend (ESTRPIPE); WASAPI: invalidated client, reopen (not yet run on hardware) | same | handled by Chromium |
| Crash isolation | driver crash kills only the sidecar; app restarts it | takes the whole app down | n/a |
| Packaging | one 380 KB binary (Linux, stripped, links libasound) in `resources/bin/` | one .node per OS/arch, N-API so no Electron rebuild | 0 |
| CI build | clean release build 7 s on 4 cores (Linux, measured); Windows estimated 1 to 2 min cold (the `windows` crate), seconds with a cargo cache; Rust is preinstalled on GitHub runners | similar plus napi CLI | 0 |

Why A over B: the PCM rate is tiny for a pipe (24/192 stereo is 1.15 MB/s), so an addon gains
nothing measurable, while the sidecar keeps blocking audio calls and driver bugs out of
Electron main, needs no N-API glue and is testable alone from a shell (`run.sh`).
Why not cpal: its WASAPI backend only opens shared streams (`AUDCLNT_SHAREMODE_SHARED`
hard-coded in `host/wasapi/device.rs`, checked in cpal 0.18.1), so it cannot do exclusive.

**Proof (spike, Linux, no sound card).** `spikes/native-output/run.sh` plays WAVs through the
sidecar into an ALSA `file` PCM (no plug, no dmix, rate resampling off), then compares sha256
of the capture with the WAV data chunks: 24/96 + 24/96 packed (`17fda897…`), the same as
24-in-32 S32_LE (`63d1c633…`), and 16/44.1 (`f447b00e…`) all match; a 24/96 then 16/44.1
queue opens the device twice. snd-aloop is not available here (no kernel modules) nor on
GitHub's Azure kernels (Launchpad bug 1970586), so the `file` tap is the L5 stand-in: it
receives the same bytes `hw:` would. The Windows path is compile-checked only.

**DSP.** Keep it in Web Audio (B07, B09). Modes: *Shared* = Web Audio with every DSP stage;
*Bit-perfect* = FFmpeg decode in main straight to `stack-out`, no DSP, volume at 100 % or
hardware volume, renderer only receives position events and a decimated copy for visuals.
"Exclusive with DSP" (porting the biquads and limiter to Rust, B07's tests as reference) is
deferred until someone asks; the signal path panel says why it is unavailable.

**Linux notes.** PipeWire and PulseAudio hold `hw:` while busy and release it when idle
(suspend after a few seconds); on EBUSY the app names the holder and falls back to Shared.
`--list` enumerates ALSA hints; B20 should list `hw:` cards with their supported rates.

## B20 plan
1. Move `spikes/native-output/sidecar` to `native/stack-out/`; add a cargo build step to CI
   (both OS, cargo cache) and `extraResources` to electron-builder; note sizes in the handoff.
2. `src/main/output/`: spawn, frame protocol (F/D/E/X/Q in, JSON-line events out), restart
   on exit, device list, EBUSY and device-lost fall back to Shared with a reason.
3. Feed it from B09's FFmpeg decoder in main (`-f s24le/s16le/s32le` at the source rate);
   queue the next track as soon as the current one is fully decoded (gapless).
4. Exclusive toggle: `X` frame releases the device at once; setting `output.mode`.
5. Signal path panel from `stages()`; amber with the stage named when DSP is on.
6. L5: CI runs `run.sh`-style hashes for 24/96 and 16/44.1 through the app; V3 on Teo's PC
   confirms WASAPI exclusive and unplug/sleep recovery on real hardware.
