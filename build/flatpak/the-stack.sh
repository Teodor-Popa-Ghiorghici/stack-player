#!/bin/sh
# Starts Electron through zypak, which gives Chromium's sandbox what Flatpak allows.
exec zypak-wrapper /app/lib/the-stack/the-stack "$@"
