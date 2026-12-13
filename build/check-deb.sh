#!/usr/bin/env bash
# CI (Linux): installs the built .deb, checks what the OS sees (binary, .desktop entry with
# its MIME types and %U, icon, MIME database), launches the INSTALLED app with the smoke
# scenario (tools/smoke, with MPRIS checked through playerctl on a private D-Bus session),
# then removes the package silently and checks that nothing is left behind.
set -euo pipefail
cd "$(dirname "$0")/.."
deb=$(ls dist/*.deb | head -1)
sudo=""; [ "$(id -u)" = 0 ] || sudo="sudo"
$sudo apt-get update -qq
$sudo apt-get install -y -qq playerctl dbus >/dev/null
$sudo apt-get install -y -qq "./$deb" >/dev/null
cleanup() { $sudo apt-get remove -y -qq stack-player >/dev/null 2>&1 || true; }
trap cleanup EXIT

desktop=/usr/share/applications/the-stack.desktop
test -x "/opt/The Stack/the-stack" || { echo "binary missing"; exit 1; }
test -x "/opt/The Stack/resources/ffmpeg/ffmpeg" || { echo "bundled decoder missing"; exit 1; }
test -f "/opt/The Stack/resources/ffmpeg/COPYING.LGPLv2.1" || { echo "LGPL text missing"; exit 1; }
test -f "/opt/The Stack/LICENSES.chromium.html" || { echo "Chromium licences missing"; exit 1; }
test -f "$desktop" || { echo "desktop file missing"; exit 1; }
grep -q '^Exec=.*%U' "$desktop" || { echo "Exec lacks %U"; exit 1; }
for m in audio/flac audio/mpeg audio/x-mpegurl application/x-lrc inode/directory; do
  grep -q "^MimeType=.*$m;" "$desktop" || { echo "MimeType lacks $m"; cat "$desktop"; exit 1; }
done
ls /usr/share/icons/hicolor/*/apps/the-stack.png >/dev/null || { echo "icon missing"; exit 1; }
# the two types shared-mime-info does not know: the package's file must have reached the MIME
# database (globs2 is what the trigger rebuilds; xdg-mime on a bare runner guesses from content)
grep -q ':application/x-lrc:\*\.lrc' /usr/share/mime/globs2 || { echo ".lrc is not in the MIME database"; exit 1; }
grep -q ':application/x-stacktheme:\*\.stacktheme' /usr/share/mime/globs2 || { echo ".stacktheme is not in the MIME database"; exit 1; }
echo "deb installed and registered: $deb"

# the real Chromium sandbox where the user can use it (a root shell in a container cannot)
flags="--mpris"; [ "$(id -u)" = 0 ] || flags="$flags --sandbox"
dbus-run-session -- xvfb-run -a -s "-screen 0 1920x1080x24" \
  node tools/smoke/run.mjs --exe "/opt/The Stack/the-stack" --name deb $flags

cleanup
trap - EXIT
! dpkg -s stack-player 2>/dev/null | grep -q "^Status: install ok installed" || { echo "package still installed"; exit 1; }
test ! -e "/opt/The Stack/the-stack" || { echo "binary left behind"; exit 1; }
test ! -e "$desktop" || { echo "desktop file left behind"; exit 1; }
test ! -e /usr/share/mime/packages/the-stack.xml || { echo "MIME file left behind"; exit 1; }
! grep -q "x-stacktheme" /usr/share/mime/globs2 || { echo "MIME database still lists .stacktheme"; exit 1; }
echo "deb removed cleanly"
