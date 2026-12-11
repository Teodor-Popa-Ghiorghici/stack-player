/* MPEG audio (MP3, MP2) stream info from the first frame: Xing/Info + LAME, VBRI, or a
   constant-bitrate estimate. Never decodes or walks the whole stream. */
import { u32be, u16be, startsWith } from './bytes.js';

/** @typedef {import('./bytes.js').ByteSource} ByteSource */
/** @typedef {import('./model.js').Tech} Tech */

const RATES = [
  [11025, 12000, 8000], // MPEG 2.5
  [0, 0, 0],
  [22050, 24000, 16000], // MPEG 2
  [44100, 48000, 32000], // MPEG 1
];
/* kbps by [v1?][layer bits: 1 = III, 2 = II, 3 = I] */
const BR = {
  v1: [
    [],
    [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
    [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  ],
  v2: [
    [],
    [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
    [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
    [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  ],
};

/** @param {Uint8Array} b @param {number} o */
export function frameHeader(b, o) {
  if (o + 4 > b.length || b[o] !== 0xff || (b[o + 1] & 0xe0) !== 0xe0) return null;
  const ver = (b[o + 1] >> 3) & 3;
  const layerBits = (b[o + 1] >> 1) & 3;
  const bri = b[o + 2] >> 4;
  const sri = (b[o + 2] >> 2) & 3;
  if (ver === 1 || layerBits === 0 || bri === 0 || bri === 15 || sri === 3) return null;
  const layer = 4 - layerBits;
  const v1 = ver === 3;
  const kbps = (v1 ? BR.v1 : BR.v2)[layerBits][bri];
  const rate = RATES[ver][sri];
  const pad = (b[o + 2] >> 1) & 1;
  const channels = b[o + 3] >> 6 === 3 ? 1 : 2;
  const spf = layer === 1 ? 384 : layer === 3 && !v1 ? 576 : 1152;
  const size =
    layer === 1
      ? Math.floor((12 * kbps * 1000) / rate + pad) * 4
      : Math.floor(((spf / 8) * kbps * 1000) / rate) + pad;
  return { v1, layer, kbps, rate, channels, spf, size };
}

/**
 * @param {ByteSource} src
 * @param {number} start first byte after any ID3v2 tag
 * @param {number} end   first byte of any trailing tag
 * @returns {Promise<Tech | null>}
 */
export async function readMpeg(src, start, end) {
  const win = await src.read(start, 131072);
  let o = -1;
  /** @type {ReturnType<typeof frameHeader>} */
  let h = null;
  for (let i = win.indexOf(0xff); i !== -1 && i + 4 <= win.length; i = win.indexOf(0xff, i + 1)) {
    const a = frameHeader(win, i);
    if (!a) continue;
    /* a real frame is followed by another with the same version and rate */
    const b = i + a.size + 4 <= win.length ? frameHeader(win, i + a.size) : a;
    if (b && b.rate === a.rate && b.v1 === a.v1 && b.layer === a.layer) {
      o = i;
      h = a;
      break;
    }
  }
  if (!h) return null;
  const codec = h.layer === 3 ? 'mp3' : h.layer === 2 ? 'mp2' : 'mp1';
  /** @type {Tech} */
  const tech = {
    container: codec,
    codec,
    lossless: false,
    duration: 0,
    sampleRate: h.rate,
    channels: h.channels,
  };
  const side = h.v1 ? (h.channels === 1 ? 17 : 32) : h.channels === 1 ? 9 : 17;
  const x = o + 4 + side;
  let frames = 0;
  let bytes = 0;
  if (startsWith(win, 'Xing', x) || startsWith(win, 'Info', x)) {
    const flags = u32be(win, x + 4);
    let p = x + 8;
    if (flags & 1) (frames = u32be(win, p)), (p += 4);
    if (flags & 2) (bytes = u32be(win, p)), (p += 4);
    if (flags & 4) p += 100;
    if (flags & 8) p += 4;
    if (startsWith(win, 'LAME', p) || startsWith(win, 'Lavc', p) || startsWith(win, 'Lavf', p)) {
      const d = win[p + 21];
      const e = win[p + 22];
      const f = win[p + 23];
      tech.gapless = { delay: (d << 4) | (e >> 4), padding: ((e & 15) << 8) | f };
    }
  } else if (startsWith(win, 'VBRI', o + 36)) {
    bytes = u32be(win, o + 36 + 10);
    frames = u32be(win, o + 36 + 14);
    tech.gapless = { delay: u16be(win, o + 36 + 6), padding: 0 };
  }
  const audioBytes = end - (start + o);
  if (frames > 0) {
    tech.duration = (frames * h.spf) / h.rate;
    if (tech.gapless) tech.duration = Math.max(0, tech.duration - (tech.gapless.delay + tech.gapless.padding) / h.rate);
    tech.bitrate = Math.round(((bytes || audioBytes) * 8) / ((frames * h.spf) / h.rate));
  } else {
    tech.bitrate = h.kbps * 1000;
    tech.duration = (audioBytes * 8) / tech.bitrate;
  }
  return tech;
}
