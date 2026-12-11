/* WavPack and Monkey's Audio stream headers. Their tags are APEv2 (apev2.js). */
import { u16le, u32le, startsWith } from './bytes.js';

/** @typedef {import('./bytes.js').ByteSource} ByteSource */
/** @typedef {import('./model.js').Tech} Tech */

const WV_RATES = [6000, 8000, 9600, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 64000, 88200, 96000, 192000];

/** @param {ByteSource} src @param {number} end first byte of trailing tags @returns {Promise<Tech | null>} */
export async function readWavPack(src, end) {
  const b = await src.read(0, 4096);
  if (!startsWith(b, 'wvpk') || b.length < 32) return null;
  const blockSize = u32le(b, 4) + 8;
  let samples = u32le(b, 12);
  if (samples !== 0xffffffff && b[11]) samples += b[11] * 2 ** 32;
  const flags = u32le(b, 24);
  const rateIdx = (flags >> 23) & 15;
  let sampleRate = WV_RATES[rateIdx] || 0;
  let channels = flags & 4 ? 1 : 2;
  /* metadata sub-blocks: channel count for multichannel files, custom sample rates */
  for (let o = 32; o + 2 <= Math.min(blockSize, b.length); ) {
    const id = b[o];
    const large = id & 0x80;
    const words = large ? b[o + 1] | (b[o + 2] << 8) | (b[o + 3] << 16) : b[o + 1];
    const d = o + (large ? 4 : 2);
    const len = words * 2 - (id & 0x40 ? 1 : 0);
    const fn = id & 0x3f;
    if (fn === 0x0d && len >= 1) channels = b[d];
    if (fn === 0x27 && rateIdx === 15 && len >= 3) sampleRate = b[d] | (b[d + 1] << 8) | (b[d + 2] << 16);
    o = d + words * 2;
  }
  const float = (flags & 0x80) !== 0;
  const duration = sampleRate && samples !== 0xffffffff ? samples / sampleRate : 0;
  return {
    container: 'wavpack',
    codec: 'wavpack',
    lossless: (flags & 8) === 0,
    duration,
    sampleRate,
    channels,
    bitDepth: float ? 32 : ((flags & 3) + 1) * 8,
    bitrate: duration ? Math.round((end * 8) / duration) : undefined,
  };
}

/** @param {ByteSource} src @param {number} end @returns {Promise<Tech | null>} */
export async function readMonkeys(src, end) {
  const b = await src.read(0, 256);
  if (!startsWith(b, 'MAC ')) return null;
  const version = u16le(b, 4);
  let blocksPerFrame, finalBlocks, totalFrames, bitDepth, channels, sampleRate;
  if (version >= 3980) {
    const h = u32le(b, 8);
    blocksPerFrame = u32le(b, h + 4);
    finalBlocks = u32le(b, h + 8);
    totalFrames = u32le(b, h + 12);
    bitDepth = u16le(b, h + 16);
    channels = u16le(b, h + 18);
    sampleRate = u32le(b, h + 20);
  } else {
    const level = u16le(b, 6);
    const flags = u16le(b, 8);
    channels = u16le(b, 10);
    sampleRate = u32le(b, 12);
    totalFrames = u32le(b, 24);
    finalBlocks = u32le(b, 28);
    bitDepth = flags & 1 ? 8 : flags & 8 ? 24 : 16;
    blocksPerFrame = version >= 3950 ? 73728 * 4 : version >= 3900 || (version >= 3800 && level === 4000) ? 73728 : 9216;
  }
  const samples = totalFrames ? (totalFrames - 1) * blocksPerFrame + finalBlocks : 0;
  const duration = sampleRate ? samples / sampleRate : 0;
  return {
    container: 'ape',
    codec: 'ape',
    lossless: true,
    duration,
    sampleRate,
    channels,
    bitDepth,
    bitrate: duration ? Math.round((end * 8) / duration) : undefined,
  };
}
