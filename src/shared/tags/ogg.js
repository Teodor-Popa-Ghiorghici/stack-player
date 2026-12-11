/* Ogg (Vorbis, Opus, FLAC): header packets for info and comments, the granule position
   of the last page for the duration. Reads the head pages and the tail only. */
import { u32le, u16le, u64le, startsWith, lastIndexOf } from './bytes.js';
import { parseVorbisComment } from './vorbis.js';
import { streamInfo } from './flac.js';

/** @typedef {import('./bytes.js').ByteSource} ByteSource */
/** @typedef {import('./model.js').Tags} Tags */
/** @typedef {import('./model.js').Tech} Tech */

const MAX_HEADER = 32 * 1024 * 1024;

/**
 * Yields the first `want` packets of the first logical stream.
 * @param {ByteSource} src @param {number} start @param {number} want
 */
async function headerPackets(src, start, want) {
  /** @type {Uint8Array[]} */
  const packets = [];
  /** @type {Uint8Array[]} */
  let parts = [];
  let o = start;
  let serial = -1;
  while (packets.length < want && o + 27 <= src.size && o - start < MAX_HEADER) {
    const h = await src.read(o, 27);
    if (!startsWith(h, 'OggS')) break;
    const n = h[26];
    const segs = await src.read(o + 27, n);
    const s = u32le(h, 14);
    if (serial === -1) serial = s;
    let at = o + 27 + n;
    const total = segs.reduce((a, x) => a + x, 0);
    const body = s === serial ? await src.read(at, total) : new Uint8Array(0);
    let p = 0;
    for (let i = 0; i < n && s === serial; i++) {
      parts.push(body.subarray(p, p + segs[i]));
      p += segs[i];
      if (segs[i] < 255) {
        packets.push(concat(parts));
        parts = [];
        if (packets.length >= want) break;
      }
    }
    o = at + total;
  }
  return { packets, serial };
}

/** @param {Uint8Array[]} parts */
function concat(parts) {
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) out.set(p, (o += p.length) - p.length);
  return out;
}

/** Granule position of the last page of `serial`. @param {ByteSource} src @param {number} serial */
async function lastGranule(src, serial) {
  for (let span = 65536; span <= 1048576; span *= 4) {
    const from = Math.max(0, src.size - span);
    const tail = await src.read(from, src.size - from);
    for (let i = lastIndexOf(tail, 'OggS'); i >= 0; i = lastIndexOf(tail.subarray(0, i), 'OggS')) {
      if (i + 27 <= tail.length && u32le(tail, i + 14) === serial) {
        const g = u64le(tail, i + 6);
        if (g < 2 ** 53) return g;
      }
    }
    if (from === 0) break;
  }
  return 0;
}

/**
 * @param {ByteSource} src @param {number} start @param {Tags} t @param {{pictures?: boolean}} opt
 * @returns {Promise<Tech | null>}
 */
export async function readOgg(src, start, t, opt) {
  const { packets, serial } = await headerPackets(src, start, 2);
  const id = packets[0];
  if (!id) return null;
  /** @type {Tech} */
  let tech;
  let rate;
  let skip = 0;
  if (startsWith(id, '\x01vorbis')) {
    rate = u32le(id, 12);
    tech = { container: 'ogg', codec: 'vorbis', lossless: false, duration: 0, sampleRate: rate, channels: id[11] };
    const nominal = u32le(id, 20);
    if (nominal > 0 && nominal < 2 ** 31) tech.bitrate = nominal;
    if (packets[1] && startsWith(packets[1], '\x03vorbis')) parseVorbisComment(packets[1].subarray(7), t, opt);
  } else if (startsWith(id, 'OpusHead')) {
    /* Opus always decodes at 48 kHz; the header's rate is only the source's */
    rate = 48000;
    skip = u16le(id, 10);
    tech = { container: 'ogg', codec: 'opus', lossless: false, duration: 0, sampleRate: 48000, channels: id[9] };
    if (packets[1] && startsWith(packets[1], 'OpusTags')) parseVorbisComment(packets[1].subarray(8), t, opt);
  } else if (startsWith(id, '\x7fFLAC') && startsWith(id, 'fLaC', 9)) {
    tech = { ...streamInfo(id.subarray(17)), container: 'ogg' };
    rate = tech.sampleRate || 0;
    if (packets[1] && (packets[1][0] & 0x7f) === 4) parseVorbisComment(packets[1].subarray(4), t, opt);
  } else return null;
  if (rate) {
    const g = await lastGranule(src, serial);
    tech.duration = Math.max(0, (g - skip) / rate);
    if (tech.duration && !tech.bitrate) tech.bitrate = Math.round((src.size * 8) / tech.duration);
  }
  return tech;
}
