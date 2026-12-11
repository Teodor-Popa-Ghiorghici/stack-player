#!/usr/bin/env bash
# B08 spike: build the sidecar, make 24/96 and 16/44.1 test WAVs, play them through an ALSA
# PCM that records exactly what it is given, and compare hashes. Needs cargo, ffmpeg,
# libasound2-dev. Uses snd-aloop instead when STACK_ALOOP=1 and the module loads.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="${WORK:-$here/out}"
rm -rf "$work" && mkdir -p "$work/home"
s=$SECONDS; ( cd "$here/sidecar" && cargo build --release -q ); echo "build $((SECONDS-s))s"
bin="$here/sidecar/target/release/stack-out"
ls -l "$bin" | awk '{print "sidecar bytes", $5}'

ff() { ffmpeg -nostdin -hide_banner -loglevel error -y "$@"; }
ff -f lavfi -i "anoisesrc=d=2:c=white:r=96000:a=0.5:s=7" -ac 2 -c:a pcm_s24le "$work/a-24-96.wav"
ff -f lavfi -i "sine=f=997:r=96000:d=1.5" -ac 2 -c:a pcm_s24le "$work/b-24-96.wav"
ff -f lavfi -i "anoisesrc=d=1:c=pink:r=44100:a=0.3:s=9" -ac 2 -c:a pcm_s16le "$work/c-16-44.wav"

# The file plugin writes the exact bytes the application hands to ALSA, through no
# conversion plugin (no plug, no dmix), so it stands in for hw: when there is no sound card.
tap() { cat > "$work/home/.asoundrc" <<RC
pcm.stack_tap { type file; slave.pcm "null"; file "$1"; format "raw" }
RC
}
run() { HOME="$work/home" timeout 60 node "$here/drive.mjs" "$bin" stack_tap "$@"; }

echo '== 24/96 then 24/96 (gapless, one open), packed 24-bit'
tap "$work/cap1.raw"; run "$work/cap1.raw" "$work/a-24-96.wav" "$work/b-24-96.wav" > "$work/r1.json"
echo '== same, device wants 24-in-32 (S32_LE)'
tap "$work/cap2.raw"; run "$work/cap2.raw" --container32 "$work/a-24-96.wav" "$work/b-24-96.wav" > "$work/r2.json"
echo '== 16/44.1 file'
tap "$work/cap3.raw"; run "$work/cap3.raw" "$work/c-16-44.wav" > "$work/r3.json"
for r in r1 r2 r3; do
  node -e 'const r=require(process.argv[1]);console.log(process.argv[2],"bitPerfect="+r.bitPerfect,"opens="+r.opens,"startedMs="+r.startedMs,r.capturedSha.slice(0,16))' "$work/$r.json" "$r"
done
echo '== 24/96 then 16/44.1 (format change: drain, reopen)'
tap "$work/cap4.raw"; run "$work/cap4.raw" "$work/a-24-96.wav" "$work/c-16-44.wav" > "$work/r4.json" || true
# The file plugin truncates its file on reopen, so only the open count is checked here.
node -e 'const r=require(process.argv[1]);console.log("r4","opens="+r.opens,"(expect 2)")' "$work/r4.json"
