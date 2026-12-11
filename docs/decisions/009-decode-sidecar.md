# 009 · Decoding: our own minimal FFmpeg as a sidecar, PCM over a MessagePort

Date: 2026-12-11 · Prompt: B09 (spike, step 1) · Feeds: B12, B20, the listen suites

**Decision: decode every file with a bundled, decode-only FFmpeg 7.1.1 that we build
ourselves (LGPL, no external libraries), one process per playing or preloading track,
streaming float32 PCM at the file's rate to an AudioWorklet over a MessagePort.**

## What the spike measured (cloud, 4 cores)

| Check | Result |
| --- | --- |
| Spawn to first PCM, our build | 5 to 12 ms (distro FFmpeg 6.1: about 40 ms); budget 80 ms |
| Seek (`-ss` before `-i`, a new process) | same 5 to 12 ms; budget 50 ms; sample-accurate (accurate_seek) |
| MP3 LAME/Xing gapless, Opus pre-skip, Vorbis, FLAC, ALAC, WavPack, AIFF, WAV | exact track lengths on the L2 set |
| AAC (MP4 edit list) | FFmpeg skips the priming but keeps the end padding: 441344 frames for a 441037-frame track |
| Binary size | 2.7 MB Linux, 2.6 MB Windows (mingw cross build), only libc/libm (Linux) or system DLLs (Windows) |
| Build time | 26 s Linux, 51 s Windows cross build, cached in CI by the build script's hash |

## Why
- A minimal build starts several times faster than a full one (fewer components to
  register and probe), small enough that a warm process is not needed.
- Prebuilt "LGPL" builds were not reachable from cloud sessions, are 100+ MB, and carry
  codecs we do not need. The source tarball (ffmpeg.org, mirrored by Ubuntu's archive) is
  pinned by SHA-256 in `vendor/ffmpeg/fetch.mjs`.
- AAC end padding: we trim it ourselves (`src/main/decode/mp4.js`): exact length =
  `mdhd` duration minus the edit list's `media_time` (the edit list's own duration is in
  movie units, milliseconds here, too coarse); an `iTunSMPB` tag wins when present.
- 16-bit sources become float by FFmpeg's exact `x / 32768`, so lossless files null to
  silence (Chromium's `decodeAudioData` divided positives by 32767).

## Consequences
- `vendor/ffmpeg/<platform>-<arch>/ffmpeg[.exe]` is built by `node vendor/ffmpeg/fetch.mjs`
  (Linux natively, Windows by `--target win32-x64` with mingw-w64). CI builds both once and
  caches them; electron-builder ships the platform's binary in `resources/ffmpeg/`.
- Windows developers without a vendored build fall back to an `ffmpeg` on PATH (logged).
- The Linux binary needs glibc 2.35 or later (built on ubuntu-latest); an older-glibc build
  container is a follow-up if a distro needs it.
- Formats beyond the decoder list in `build.sh` (video files, rare codecs) report
  "unsupported" rather than playing.
