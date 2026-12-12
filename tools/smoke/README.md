# tools/smoke · the install smoke scenario (B24)

`node tools/smoke/run.mjs --exe <installed binary> [--mpris] [--sandbox] [--version x.y.z] [--name label]`

Launches an installed app on a throwaway profile with one generated WAV on the command line and checks: the app is
packaged and has the version of `package.json`, the file plays and the clock moves (bundled FFmpeg and the engine
work), About shows the version and the FFmpeg source offer, Help opens, no console errors or warnings, the app quits.
`--mpris` (Linux, needs a D-Bus session and `playerctl`) adds: the player is listed, status is Playing, the title is
the file, `playerctl pause` pauses the app and `play` resumes it. `--sandbox` keeps Chromium's sandbox on (CI as a
normal user; a root shell in a container cannot). Results: `artifacts/smoke/<label>.json`.

CI runs it between a silent install and a silent uninstall: `build/check-deb.sh` (Linux, under `dbus-run-session` and
`xvfb-run`) and `build/check-nsis.ps1` (Windows). By hand: `npm run dist:linux && bash build/check-deb.sh`.
