/* What the native path sends the device, and the FFmpeg and sidecar command lines for it.
   Pure, so every choice is unit tested.

   Bit-perfect: the file's own rate, channels and samples. Only lossless steps are allowed
   when the device asks for them: a wider slot (16 or 24 bits in 32, the low bits zero).
   Exclusive: the same first, then FFmpeg converts rate, depth or channels to what the
   device takes, and the signal path names each conversion. Lossy files have no "own"
   samples (the decoder makes float), so they get 32-bit integers in both modes. */
import { join } from 'node:path';

/** @typedef {import('./frames.js').PcmFormat} PcmFormat */
/** @typedef {import('../decode/info.js').SourceInfo} SourceInfo */
/** @typedef {'bitperfect' | 'exclusive'} NativeMode */
/**
 * @typedef {{fmt: PcmFormat, pad: boolean, convert: string[]}} Attempt
 *   pad: a wider slot than the file's depth (lossless); convert: what FFmpeg changes
 *   ('rate', 'depth', 'channels'), empty when the samples are the file's
 */

const CODEC = { 2: 'pcm_s16le', 3: 'pcm_s24le', 4: 'pcm_s32le' };
const RAW = { 2: 's16le', 3: 's24le', 4: 's32le' };

/** @param {SourceInfo} i @returns {PcmFormat} */
export function ownFormat(i) {
  const ch = Math.max(1, i.channels || 2);
  if (!i.lossless) return { rate: i.rate, channels: ch, bits: 32, container: 4, float: false };
  if (/^flt/.test(i.sampleFormat) && (i.bits || 32) === 32) return { rate: i.rate, channels: ch, bits: 32, container: 4, float: true };
  const b = i.bits || 16;
  if (b <= 16) return { rate: i.rate, channels: ch, bits: 16, container: 2, float: false };
  if (b <= 24) return { rate: i.rate, channels: ch, bits: 24, container: 3, float: false };
  return { rate: i.rate, channels: ch, bits: 32, container: 4, float: false };
}

/**
 * The formats to offer the device, best first.
 * @param {SourceInfo} i @param {NativeMode} mode @returns {Attempt[]}
 */
export function attempts(i, mode) {
  const own = ownFormat(i);
  /** @type {Attempt[]} */
  const out = [{ fmt: own, pad: false, convert: [] }];
  if (!own.float && own.container < 4) out.push({ fmt: { ...own, bits: 32, container: 4 }, pad: true, convert: [] });
  if (mode === 'bitperfect' && i.lossless) return out;
  /* from here FFmpeg changes the samples: exclusive mode (or a lossy file) only */
  const ch = Math.min(own.channels, 2);
  for (const rate of [own.rate, 48000, 44100])
    for (const container of [4, 2]) {
      const fmt = { rate, channels: ch, bits: container * 8, container, float: false };
      const convert = [
        ...(rate !== own.rate ? ['rate'] : []),
        ...(own.float || container * 8 < own.bits ? ['depth'] : []),
        ...(ch !== own.channels ? ['channels'] : []),
      ];
      if (!out.some((a) => a.fmt.rate === rate && a.fmt.container === container && a.fmt.channels === ch && !a.fmt.float)) out.push({ fmt, pad: false, convert });
    }
  return out;
}

/**
 * FFmpeg straight to raw PCM in the attempt's format: no filter unless a conversion was
 * asked for, so a lossless file's samples reach the pipe untouched.
 * @param {{path: string, start?: number, fmt: PcmFormat, own: PcmFormat}} o
 */
export function feedArgs(o) {
  const f = o.fmt;
  const codec = f.float ? 'pcm_f32le' : CODEC[/** @type {2 | 3 | 4} */ (f.container)];
  const raw = f.float ? 'f32le' : RAW[/** @type {2 | 3 | 4} */ (f.container)];
  return [
    '-hide_banner', '-nostdin', '-nostats', '-loglevel', 'error',
    ...(o.start && o.start > 0 ? ['-ss', o.start.toFixed(6)] : []),
    '-i', o.path, '-map', '0:a:0', '-vn',
    ...(f.channels !== o.own.channels ? ['-ac', String(f.channels)] : []),
    ...(f.rate !== o.own.rate ? ['-ar', String(f.rate)] : []),
    '-c:a', codec, '-f', raw, '-',
  ];
}

/** Stream info only (FFmpeg prints it, then has no output to write). @param {string} path */
export const probeArgs = (path) => ['-hide_banner', '-nostdin', '-nostats', '-loglevel', 'info', '-i', path];

/**
 * Which stack-out to run: STACK_OUT, the packaged copy, the cargo build; null if none.
 * @param {{env: Record<string, string | undefined>, platform: string, resourcesPath?: string,
 *   packaged: boolean, root: string, exists: (p: string) => boolean}} o
 * @returns {{bin: string, from: 'env' | 'packaged' | 'cargo'} | null}
 */
export function findStackOut(o) {
  const exe = o.platform === 'win32' ? 'stack-out.exe' : 'stack-out';
  if (o.env.STACK_OUT) return { bin: o.env.STACK_OUT, from: 'env' };
  if (o.packaged && o.resourcesPath) {
    const p = join(o.resourcesPath, 'bin', exe);
    if (o.exists(p)) return { bin: p, from: 'packaged' };
  }
  const c = join(o.root, 'native', 'stack-out', 'target', 'release', exe);
  return o.exists(c) ? { bin: c, from: 'cargo' } : null;
}

/** @param {{device: string, paced: boolean}} o */
export const sidecarArgs = (o) => ['--device', o.device || 'default', ...(o.paced ? ['--paced'] : [])];
