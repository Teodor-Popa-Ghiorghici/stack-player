/* FFmpeg command lines and where the binary lives. Pure, so both are unit tested. */
import { join } from 'node:path';

/* Mono stays mono (the worklet doubles it), stereo is untouched (bit-exact), anything
   wider is folded to stereo by FFmpeg's matrix. */
const LAYOUT = 'aformat=channel_layouts=mono|stereo';
/* only used when a gapless join crosses sample rates: the context cannot change mid-stream */
const RESAMPLE = 'filter_size=64:phase_shift=10:cutoff=0.97';

/**
 * @param {{path: string, start?: number, rate?: number}} o
 *   start: seconds to seek to before decoding; rate: resample to this rate (0: the file's)
 */
export function decodeArgs(o) {
  const af = o.rate ? `${LAYOUT},aresample=${o.rate}:${RESAMPLE}` : LAYOUT;
  return [
    '-hide_banner', '-nostdin', '-nostats', '-loglevel', 'info',
    ...(o.start && o.start > 0 ? ['-ss', o.start.toFixed(6)] : []),
    '-i', o.path, '-map', '0:a:0', '-vn', '-af', af,
    '-f', 'wav', '-c:a', 'pcm_f32le', '-',
  ];
}

/** A cheap whole-file pass for the waveform: mono at a low rate. @param {string} path */
export const peaksArgs = (path) => [
  '-hide_banner', '-nostdin', '-nostats', '-loglevel', 'error',
  '-i', path, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '4000', '-f', 'f32le', '-c:a', 'pcm_f32le', '-',
];

/**
 * Which FFmpeg to run: STACK_FFMPEG, the packaged copy, the vendored build, else PATH.
 * @param {{env: Record<string, string | undefined>, platform: string, arch: string,
 *   resourcesPath?: string, packaged: boolean, root: string, exists: (p: string) => boolean}} o
 * @returns {{bin: string, from: 'env' | 'packaged' | 'vendor' | 'path'}}
 */
export function findFfmpeg(o) {
  const exe = o.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  if (o.env.STACK_FFMPEG) return { bin: o.env.STACK_FFMPEG, from: 'env' };
  if (o.packaged && o.resourcesPath) {
    const p = join(o.resourcesPath, 'ffmpeg', exe);
    if (o.exists(p)) return { bin: p, from: 'packaged' };
  }
  const v = join(o.root, 'vendor', 'ffmpeg', `${o.platform}-${o.arch}`, exe);
  if (o.exists(v)) return { bin: v, from: 'vendor' };
  return { bin: exe, from: 'path' };
}
