# 011 · Release: unsigned installers, a draft release, install checks in CI

Date: 2026-12-12 · Prompt: B24

**Decision: ship an NSIS installer, a portable exe and a zip for Windows, and a .deb and an AppImage for Linux,
unsigned. A release workflow builds them, installs and uninstalls each package silently with a smoke run between,
writes SHA-256 checksums and creates a draft GitHub release that a person publishes.**

## Why
- **Unsigned.** A code-signing certificate costs money every year and is a decision about identity that is Teo's. The
  installer works without it; Windows SmartScreen shows "Windows protected your PC" until the app has reputation.
  Signing can be added later in `electron-builder.yml` without changing where settings live (appId is frozen, 001).
- **Per-user NSIS install** (`perMachine: false`): no administrator prompt, installs into the user's profile, and
  uninstall never deletes settings or the library (`deleteAppDataOnUninstall: false`).
- **Draft release only.** A tag must equal `package.json`'s version; the workflow never publishes. The same build and
  checks also run on every pull request (`ci.yml`), whose artifacts hold the installers for 14 days.
- **Install checks in CI**: the installed program is what users run, so the smoke scenario (`tools/smoke`) runs on
  it, not on the source tree: the .deb under a private D-Bus session with `playerctl` as the MPRIS check, the NSIS
  installer on a Windows runner, each followed by a silent removal and a check that nothing is left.
- **Flatpak**: a manifest, desktop file and metainfo are in `build/flatpak/`, built by hand from `npm run pack`
  (the runtimes are about 1 GB, too heavy for every run). A unit test keeps ids, command and MIME types in step with
  `electron-builder.yml`. The sandbox has no network and no raw devices, so exclusive ALSA output falls back to shared.
- **FFmpeg (LGPL 2.1+)** is a separate program in `resources/ffmpeg/`, with its licence text beside it; the About page
  names the exact source tarball and build recipe and says the program may be replaced.

## Not done
- No code signing, no auto-update, no Mac build, no AppImage launch in CI (it needs FUSE), no Flatpak build in CI.
- The taskbar thumbnail buttons and the Windows media overlay need a person at a Windows PC (V3).
