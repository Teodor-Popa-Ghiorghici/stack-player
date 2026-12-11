/* APEv2 (and APEv1) tags: the native tags of WavPack and Monkey's Audio, sometimes found
   at the end of MP3s. Located from the footer, so only the tail of a file is read. */
import { ascii, decode, u32le, startsWith, zeroAt } from './bytes.js';
import { setField, addFormat, emptyTags } from './model.js';

/** @typedef {import('./bytes.js').ByteSource} ByteSource */
/** @typedef {import('./model.js').Tags} Tags */

const KEYS = /** @type {Record<string, string>} */ ({
  YEAR: 'DATE',
  TRACK: 'TRACKNUMBER',
  DISC: 'DISCNUMBER',
  'ALBUM ARTIST': 'ALBUMARTIST',
  'ALBUMARTIST': 'ALBUMARTIST',
});

/**
 * Finds an APE tag that ends at `end` (file size, or the start of an ID3v1 tag).
 * @param {ByteSource} src @param {number} end
 * @returns {Promise<{start: number, size: number} | null>} tag span including header
 */
export async function findApe(src, end) {
  if (end < 32) return null;
  const f = await src.read(end - 32, 32);
  if (!startsWith(f, 'APETAGEX')) return null;
  const size = u32le(f, 12);
  const hasHeader = (u32le(f, 20) & 0x80000000) !== 0;
  const total = size + (hasHeader ? 32 : 0);
  if (total > end) return null;
  return { start: end - total, size: total };
}

/**
 * @param {ByteSource} src @param {number} end
 * @param {{pictures?: boolean}} [opt]
 * @returns {Promise<{tags: Tags, start: number} | null>}
 */
export async function readApe(src, end, opt = {}) {
  const at = await findApe(src, end);
  if (!at) return null;
  const b = await src.read(at.start, at.size);
  const f = b.subarray(b.length - 32);
  const count = u32le(f, 16);
  const version = u32le(f, 8);
  let o = startsWith(b, 'APETAGEX') ? 32 : 0;
  const stop = b.length - 32;
  const t = emptyTags();
  addFormat(t, version >= 2000 ? 'apev2' : 'apev1');
  for (let i = 0; i < count && o + 8 < stop; i++) {
    const len = u32le(b, o);
    const flags = u32le(b, o + 4);
    const kEnd = zeroAt(b, o + 8, false);
    const key = ascii(b, o + 8, kEnd - o - 8);
    const val = b.subarray(kEnd + 1, kEnd + 1 + len);
    o = kEnd + 1 + len;
    const type = (flags >> 1) & 3;
    const up = key.toUpperCase();
    if (type === 1) {
      if (opt.pictures && up.startsWith('COVER ART')) {
        const nul = val.indexOf(0);
        const data = val.slice(nul + 1);
        t.pictures.push({ type: up.includes('FRONT') ? 3 : 0, mime: sniffImage(data), data });
      }
      continue;
    }
    if (type !== 0) continue;
    for (const v of decode(val, 'utf8').split('\0')) setField(t, KEYS[up] || up, v);
  }
  return { tags: t, start: at.start };
}

/** @param {Uint8Array} d */
export function sniffImage(d) {
  if (d[0] === 0x89 && d[1] === 0x50) return 'image/png';
  if (d[0] === 0x47 && d[1] === 0x49) return 'image/gif';
  if (d[0] === 0x42 && d[1] === 0x4d) return 'image/bmp';
  if (startsWith(d, 'RIFF') && startsWith(d, 'WEBP', 8)) return 'image/webp';
  return 'image/jpeg';
}
