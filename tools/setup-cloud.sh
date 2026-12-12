#!/usr/bin/env bash
# Prepares a Linux cloud session (Debian/Ubuntu) to build and test The Stack.
# Idempotent: safe to run at the start of every session.
#   bash tools/setup-cloud.sh
# Then: npm run verify ; xvfb-run -a npm run e2e
set -euo pipefail
cd "$(dirname "$0")/.."

SUDO=""
if [ "$(id -u)" -ne 0 ]; then SUDO="sudo"; fi

need_apt=()
command -v ffmpeg >/dev/null || need_apt+=(ffmpeg)
command -v xvfb-run >/dev/null || need_apt+=(xvfb xauth)
# Electron / Chromium runtime libraries
for lib in libnss3 libatk-bridge2.0-0 libgtk-3-0 libgbm1 libasound2 libxss1 libxshmfence1 libdrm2; do
  dpkg -s "$lib" >/dev/null 2>&1 || dpkg -s "${lib}t64" >/dev/null 2>&1 || need_apt+=("$lib")
done
if [ ${#need_apt[@]} -gt 0 ]; then
  echo "setup-cloud: installing ${need_apt[*]}"
  $SUDO apt-get update -qq
  # Ubuntu 24.04 renamed some libraries with a t64 suffix; try both spellings
  $SUDO apt-get install -y -qq "${need_apt[@]}" 2>/dev/null || \
    $SUDO apt-get install -y -qq $(printf '%s\n' "${need_apt[@]}" | sed -E 's/^(libatk-bridge2.0-0|libgtk-3-0|libasound2)$/\1t64/')
fi

node_major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$node_major" -lt 22 ]; then
  echo "setup-cloud: Node 22+ is required (found $node_major). Install it with your version manager." >&2
  exit 1
fi

if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci
fi
# npm ci runs electron's postinstall; re-run it if the binary is missing
[ -d node_modules/electron/dist ] || node node_modules/electron/install.js

echo "setup-cloud: ready (node $(node -v), ffmpeg $(ffmpeg -version | head -1 | cut -d' ' -f3))"
# B09: the bundled decoder (builds once, about 30 s; skipped when current)
node vendor/ffmpeg/fetch.mjs || echo "setup-cloud: bundled ffmpeg not built; the app falls back to ffmpeg on PATH" >&2
# B20: the native output sidecar (Rust; needs ALSA headers). Skipped without cargo: the
# app then offers Shared output only.
if command -v cargo >/dev/null; then
  dpkg -s libasound2-dev >/dev/null 2>&1 || { $SUDO apt-get update -qq && $SUDO apt-get install -y -qq libasound2-dev; }
  (cd native/stack-out && cargo build --release -q) || echo "setup-cloud: stack-out not built; exclusive output unavailable" >&2
fi
