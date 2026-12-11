/* ID3v2.2, 2.3 and 2.4 (frames, unsynchronisation, extended header) and ID3v1. */
import { ascii, decode, decodeUtf16, syncsafe, u24be, u32be, zeroAt, startsWith } from './bytes.js';
import { setField, addFormat, emptyTags } from './model.js';
import { genreName, GENRES } from './genres.js';

/** @typedef {import('./model.js').Tags} Tags */

const V22 = /** @type {Record<string, string>} */ ({
  TT2: 'TIT2', TP1: 'TPE1', TP2: 'TPE2', TP3: 'TPE3', TAL: 'TALB', TRK: 'TRCK', TPA: 'TPOS',
  TYE: 'TYER', TCO: 'TCON', TCM: 'TCOM', TBP: 'TBPM', TKE: 'TKEY', TPB: 'TPUB', TRC: 'TSRC',
  TCP: 'TCMP', COM: 'COMM', ULT: 'USLT', SLT: 'SYLT', PIC: 'APIC', TXX: 'TXXX', TS2: 'TSO2',
  TSA: 'TSOA', TSP: 'TSOP', TST: 'TSOT', TSC: 'TSOC',
});
/* ID3 frame -> model key (see model.js) */
const TEXT = /** @type {Record<string, string>} */ ({
  TIT2: 'TITLE', TPE1: 'ARTIST', TPE2: 'ALBUMARTIST', TPE3: 'CONDUCTOR', TALB: 'ALBUM',
  TRCK: 'TRACKNUMBER', TPOS: 'DISCNUMBER', TCOM: 'COMPOSER', TBPM: 'BPM', TKEY: 'KEY',
  TPUB: 'LABEL', TSRC: 'ISRC', TCMP: 'COMPILATION', TMOO: 'MOOD', TSO2: 'ALBUMARTISTSORT',
  TSOA: 'ALBUMSORT', TSOP: 'ARTISTSORT', TSOT: 'TITLESORT', TSOC: 'COMPOSERSORT',
  TDRC: 'DATE', TYER: 'DATE', TDOR: 'ORIGINALDATE', TORY: 'ORIGINALDATE',
});
/* comment descriptions written by encoders, not people */
const MACHINE_COMMENT = /^(itun|musicmatch|songs-db|cddb|id3v1 comment$)/i;

/** @param {Uint8Array} b remove ID3 unsynchronisation (FF 00 -> FF) */
function unsync(b) {
  const out = new Uint8Array(b.length);
  let j = 0;
  for (let i = 0; i < b.length; i++) {
    out[j++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0) i++;
  }
  return out.subarray(0, j);
}

/** @param {number} enc @param {Uint8Array} b */
function text(enc, b) {
  if (enc === 1) return decodeUtf16(b);
  if (enc === 2) return decode(b, 'utf16be');
  if (enc === 3) return decode(b, 'utf8');
  return decode(b, 'latin1');
}

/** Splits encoded text at its terminator. @param {number} enc @param {Uint8Array} b @param {number} o */
function cstr(enc, b, o) {
  const wide = enc === 1 || enc === 2;
  const end = zeroAt(b, o, wide);
  return { s: text(enc, b.subarray(o, end)), next: Math.min(b.length, end + (wide ? 2 : 1)) };
}

/** Header at the start of `head`: total tag length including header/footer, or 0. */
/** @param {Uint8Array} head */
export function id3v2Length(head) {
  if (!startsWith(head, 'ID3') || head.length < 10 || head[3] > 4) return 0;
  return 10 + syncsafe(head, 6) + (head[5] & 0x10 ? 10 : 0);
}

/**
 * @param {Uint8Array} tag the whole tag including the 10-byte header
 * @param {Tags} t
 * @param {{pictures?: boolean}} [opt]
 */
export function parseId3v2(tag, t, opt = {}) {
  const ver = tag[3];
  const flags = tag[5];
  let body = tag.subarray(10, 10 + syncsafe(tag, 6));
  if (ver < 4 && flags & 0x80) body = unsync(body);
  let o = 0;
  if (flags & 0x40) o = ver === 4 ? syncsafe(body, 0) : u32be(body, 0) + 4;
  addFormat(t, `id3v2.${ver}`);
  const idLen = ver === 2 ? 3 : 4;
  const hdr = ver === 2 ? 6 : 10;
  while (o + hdr <= body.length) {
    const id = ascii(body, o, idLen);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let size = ver === 2 ? u24be(body, o + 3) : ver === 4 ? syncsafe(body, o + 4) : u32be(body, o + 4);
    /* some v2.4 writers store plain sizes; trust whichever lands on the next frame */
    const plain = ver === 4 ? u32be(body, o + 4) : size;
    if (plain !== size) {
      const nextOk = (/** @type {number} */ n) =>
        o + hdr + n === body.length || /^[A-Z0-9]{4}$|^\0{4}$/.test(ascii(body, o + hdr + n, 4));
      if (!nextOk(size) && nextOk(plain)) size = plain;
    }
    const fflags = ver === 2 ? 0 : body[o + 9];
    let data = body.subarray(o + hdr, o + hdr + size);
    o += hdr + size;
    /* grouping identity: one extra byte before the data */
    if ((ver === 3 && fflags & 0x20) || (ver === 4 && fflags & 0x40)) data = data.subarray(1);
    if (ver === 4) {
      if (fflags & 0x01) data = data.subarray(4);
      if (fflags & 0x02) data = unsync(data);
    }
    if (ver === 3 && fflags & 0xc0) continue; /* compressed or encrypted: skip */
    if (ver === 4 && fflags & 0x0c) continue;
    frame(ver === 2 ? V22[id] || id : id, data, t, opt, ver);
  }
}

/**
 * @param {string} id @param {Uint8Array} d @param {Tags} t
 * @param {{pictures?: boolean}} opt @param {number} ver
 */
function frame(id, d, t, opt, ver) {
  if (!d.length) return;
  const enc = d[0];
  if (id === 'TXXX') {
    const desc = cstr(enc, d, 1);
    for (const v of text(enc, d.subarray(desc.next)).split('\0')) setField(t, desc.s, v);
    return;
  }
  if (id === 'TDAT' || id === 'TIME') return;
  if (id[0] === 'T') {
    const key = TEXT[id];
    const values = text(enc, d.subarray(1)).split('\0').filter(Boolean);
    if (id === 'TCON') for (const v of values) setField(t, 'GENRE', genreName(v));
    else if (key) for (const v of values) setField(t, key, v);
    return;
  }
  if (id === 'COMM' || id === 'USLT') {
    const desc = cstr(enc, d, 4);
    const v = text(enc, d.subarray(desc.next)).replace(/\0+$/, '');
    if (id === 'USLT') t.lyrics.text ??= v.trim() || undefined;
    else if (!MACHINE_COMMENT.test(desc.s)) setField(t, 'COMMENT', v);
    return;
  }
  if (id === 'SYLT') return sylt(d, t);
  if (id === 'APIC' && opt.pictures) {
    let mime, o;
    if (ver === 2) {
      /* v2.2 PIC: three-letter format instead of a MIME type */
      mime = `image/${ascii(d, 1, 3).toLowerCase().replace('jpg', 'jpeg')}`;
      o = 4;
    } else {
      const m = cstr(0, d, 1);
      mime = m.s.toLowerCase() || 'image/jpeg';
      if (!mime.includes('/')) mime = `image/${mime.replace('jpg', 'jpeg')}`;
      o = m.next;
    }
    const type = d[o];
    const desc = cstr(enc, d, o + 1);
    t.pictures.push({ type, mime, data: d.slice(desc.next) });
  }
}

/** Synchronised lyrics, kept only when stamped in milliseconds. @param {Uint8Array} d @param {Tags} t */
function sylt(d, t) {
  const enc = d[0];
  if (d[4] !== 2 || d[5] !== 1 || t.lyrics.synced) return;
  let o = cstr(enc, d, 6).next;
  /** @type {{ms: number, text: string}[]} */
  const lines = [];
  while (o < d.length) {
    const s = cstr(enc, d, o);
    if (s.next + 4 > d.length) break;
    lines.push({ ms: u32be(d, s.next), text: s.s.replace(/^[\r\n]+/, '') });
    o = s.next + 4;
  }
  if (lines.length) t.lyrics.synced = lines;
}

/** ID3v1/1.1 from the last 128 bytes. @param {Uint8Array} b @returns {Tags | null} */
export function parseId3v1(b) {
  if (b.length !== 128 || !startsWith(b, 'TAG')) return null;
  const t = emptyTags();
  const s = (/** @type {number} */ o, /** @type {number} */ n) =>
    decode(b.subarray(o, o + n), 'latin1').replace(/\0.*$/s, '').trim();
  setField(t, 'TITLE', s(3, 30));
  setField(t, 'ARTIST', s(33, 30));
  setField(t, 'ALBUM', s(63, 30));
  setField(t, 'DATE', s(93, 4));
  setField(t, 'COMMENT', s(97, b[125] === 0 && b[126] ? 28 : 30));
  if (b[125] === 0 && b[126]) t.trackNo = b[126];
  if (GENRES[b[127]]) setField(t, 'GENRE', GENRES[b[127]]);
  addFormat(t, 'id3v1');
  return t;
}
