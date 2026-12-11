#!/usr/bin/env bash
# CI (Linux): installs the built .deb and checks what the OS sees: the binary, the
# .desktop entry with its MIME types and %U, the icon. Then removes it again.
set -euo pipefail
deb=$(ls dist/*.deb | head -1)
sudo=""; [ "$(id -u)" = 0 ] || sudo="sudo"
$sudo apt-get update -qq
$sudo apt-get install -y -qq "./$deb" >/dev/null
trap '$sudo apt-get remove -y -qq stack-player >/dev/null || true' EXIT
desktop=/usr/share/applications/the-stack.desktop
test -x "/opt/The Stack/the-stack" || { echo "binary missing"; exit 1; }
test -f "$desktop" || { echo "desktop file missing"; exit 1; }
grep -q '^Exec=.*%U' "$desktop" || { echo "Exec lacks %U"; exit 1; }
for m in audio/flac audio/mpeg audio/x-mpegurl application/x-lrc inode/directory; do
  grep -q "^MimeType=.*$m;" "$desktop" || { echo "MimeType lacks $m"; cat "$desktop"; exit 1; }
done
ls /usr/share/icons/hicolor/*/apps/the-stack.png >/dev/null || { echo "icon missing"; exit 1; }
echo "deb ok: $deb"
