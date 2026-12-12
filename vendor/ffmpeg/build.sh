#!/usr/bin/env bash
# Builds the decode-only FFmpeg that The Stack bundles (LGPL, no external libraries).
# B20: integer PCM encoders and raw muxers for the native output feed (src/main/output/pcm.js).
# usage: build.sh <source-dir> <out-dir> [linux-x64|win32-x64]
# win32-x64 cross-compiles with mingw-w64 (apt: gcc-mingw-w64-x86-64).
set -euo pipefail
SRC=$(cd "$1" && pwd); OUT=$(mkdir -p "$2" && cd "$2" && pwd); TARGET=${3:-linux-x64}
DEMUXERS=wav,w64,aiff,flac,mov,mp3,ogg,matroska,wv,ape,aac,ac3,eac3,dsf,iff,tta,caf,asf,au,mpc,mpc8,tak,dts,truehd,mlp,amr,ape,sln
DECODERS=pcm_s8,pcm_u8,pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_s32be,pcm_f32le,pcm_f32be,pcm_f64le,pcm_f64be,pcm_s16le_planar,pcm_s24le_planar,pcm_s32le_planar,pcm_u16le,pcm_u16be,pcm_u24le,pcm_u24be,pcm_u32le,pcm_u32be,pcm_alaw,pcm_mulaw,pcm_lxf,flac,alac,wavpack,ape,tta,tak,mp1,mp1float,mp2,mp2float,mp3,mp3float,aac,aac_fixed,aac_latm,vorbis,opus,ac3,eac3,dca,truehd,mlp,wmav1,wmav2,wmapro,wmalossless,dsd_lsbf,dsd_msbf,dsd_lsbf_planar,dsd_msbf_planar,mpc7,mpc8,amrnb,amrwb,adpcm_ima_wav,adpcm_ms,gsm,gsm_ms
PARSERS=aac,aac_latm,ac3,flac,mpegaudio,opus,vorbis,dca,mlp,tak
CROSS=()
[ "$TARGET" = win32-x64 ] && CROSS=(--enable-cross-compile --cross-prefix=x86_64-w64-mingw32- --arch=x86_64 --target-os=mingw32 --extra-ldflags=-static)
B=$(mktemp -d)
cd "$B"
"$SRC/configure" --prefix="$B/prefix" "${CROSS[@]}" \
  --disable-everything --disable-autodetect --disable-doc --disable-debug --disable-network \
  --disable-ffplay --disable-ffprobe --disable-avdevice --disable-swscale --disable-postproc \
  --enable-small --disable-gpl --disable-nonfree \
  --enable-protocol=file,pipe \
  --enable-demuxer="$DEMUXERS" --enable-decoder="$DECODERS" --enable-parser="$PARSERS" \
  --enable-muxer=wav,pcm_f32le,pcm_s16le,pcm_s24le,pcm_s32le --enable-encoder=pcm_f32le,pcm_s16le,pcm_s24le,pcm_s32le \
  --enable-filter=aresample,aformat,anull,atrim,abuffer,abuffersink \
  --enable-swresample --pkg-config-flags=--static >/dev/null
EXE=ffmpeg; [ "$TARGET" = win32-x64 ] && EXE=ffmpeg.exe
# compiler warnings from FFmpeg's own sources are noise here; errors still stop the build
make -j"$(nproc 2>/dev/null || echo 4)" "$EXE" >/dev/null 2>"$B/make.log" || { tail -40 "$B/make.log"; exit 1; }
STRIP=strip; [ "$TARGET" = win32-x64 ] && STRIP=x86_64-w64-mingw32-strip
$STRIP -o "$OUT/$EXE" "$EXE"
cp "$SRC/COPYING.LGPLv2.1" "$OUT/COPYING.LGPLv2.1"
rm -rf "$B"
echo "built $OUT/$EXE ($TARGET)"
