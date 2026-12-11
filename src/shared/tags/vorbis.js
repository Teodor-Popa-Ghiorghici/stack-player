/* Vorbis comments (FLAC, Ogg Vorbis, Opus, Ogg FLAC) and the FLAC PICTURE block they may
   embed as METADATA_BLOCK_PICTURE. */
import { decode, u32le, u32be, fromBase64 } from './bytes.js';
import { setField, addFormat } from './model.js';
import { sniffImage } from './apev2.js';

/** @typedef {import('./model.js').Tags} Tags */

/** @param {Uint8Array} b block body after any packet signature @param {Tags} t @param {{pictures?: boolean}} [opt] */
export function parseVorbisComment(b, t, opt = {}) {
  try {
    comments(b, t, opt);
  } catch {
    /* keep whatever was read before the damage */
  }
}

/** @param {Uint8Array} b @param {Tags} t @param {{pictures?: boolean}} opt */
function comments(b, t, opt) {
  addFormat(t, 'vorbis');
  let o = 4 + u32le(b, 0);
  const n = u32le(b, o);
  o += 4;
  for (let i = 0; i < n && o + 4 <= b.length; i++) {
    const len = u32le(b, o);
    const s = b.subarray(o + 4, o + 4 + len);
    o += 4 + len;
    const eq = s.indexOf(0x3d);
    if (eq <= 0) continue;
    const key = decode(s.subarray(0, eq), 'latin1').toUpperCase();
    if (key === 'METADATA_BLOCK_PICTURE' || key === 'COVERART') {
      if (!opt.pictures) continue;
      try {
        const raw = fromBase64(decode(s.subarray(eq + 1), 'latin1'));
        const p = key === 'COVERART' ? { type: 3, mime: sniffImage(raw), data: raw } : parsePicture(raw);
        if (p) t.pictures.push(p);
      } catch {
        /* a broken picture never hides the text tags */
      }
      continue;
    }
    setField(t, key, decode(s.subarray(eq + 1), 'utf8'));
  }
}

/** FLAC PICTURE block body. @param {Uint8Array} b */
export function parsePicture(b) {
  if (b.length < 32) return null;
  const type = u32be(b, 0);
  const ml = u32be(b, 4);
  const mime = decode(b.subarray(8, 8 + ml), 'latin1').toLowerCase();
  let o = 8 + ml;
  o += 4 + u32be(b, o);
  o += 16;
  const len = u32be(b, o);
  const data = b.slice(o + 4, o + 4 + len);
  return { type, mime: mime.includes('/') ? mime : sniffImage(data), data };
}
