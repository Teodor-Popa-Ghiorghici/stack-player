/* FLAC: STREAMINFO for the technical info, VORBIS_COMMENT and PICTURE blocks for tags. */
import { u24be, u32be, startsWith } from './bytes.js';
import { parseVorbisComment, parsePicture } from './vorbis.js';

/** @typedef {import('./bytes.js').ByteSource} ByteSource */
/** @typedef {import('./model.js').Tags} Tags */
/** @typedef {import('./model.js').Tech} Tech */

/** @param {Uint8Array} b STREAMINFO body (34 bytes) @returns {Tech} */
export function streamInfo(b) {
  const sampleRate = (b[10] << 12) | (b[11] << 4) | (b[12] >> 4);
  const channels = ((b[12] >> 1) & 7) + 1;
  const bitDepth = (((b[12] & 1) << 4) | (b[13] >> 4)) + 1;
  const samples = (b[13] & 15) * 2 ** 32 + u32be(b, 14);
  return {
    container: 'flac',
    codec: 'flac',
    lossless: true,
    duration: sampleRate ? samples / sampleRate : 0,
    sampleRate,
    channels,
    bitDepth,
  };
}

/**
 * @param {ByteSource} src @param {number} start offset of "fLaC" @param {Tags} t
 * @param {{pictures?: boolean}} opt
 * @returns {Promise<Tech | null>}
 */
export async function readFlac(src, start, t, opt) {
  if (!startsWith(await src.read(start, 4), 'fLaC')) return null;
  let o = start + 4;
  /** @type {Tech | null} */
  let tech = null;
  for (let guard = 0; guard < 1000 && o + 4 <= src.size; guard++) {
    const h = await src.read(o, 4);
    if (h.length < 4) break;
    const last = h[0] & 0x80;
    const type = h[0] & 0x7f;
    const len = u24be(h, 1);
    o += 4;
    if (type === 0) tech = streamInfo(await src.read(o, len));
    else if (type === 4) parseVorbisComment(await src.read(o, len), t, opt);
    else if (type === 6 && opt.pictures) {
      const p = parsePicture(await src.read(o, len));
      if (p) t.pictures.push(p);
    }
    o += len;
    if (last) break;
  }
  if (tech && tech.duration) tech.bitrate = Math.round(((src.size - o) * 8) / tech.duration);
  return tech;
}
