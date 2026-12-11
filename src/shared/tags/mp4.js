/* MP4/M4A (AAC, ALAC, FLAC-in-MP4, Opus-in-MP4): walks atom headers to `moov`, reads only
   that atom, then mvhd/mdhd/stsd for info and udta/meta/ilst for tags. */
import { ascii, decode, u16be, u32be, u64be, startsWith } from './bytes.js';
import { setField, addFormat } from './model.js';
import { GENRES } from './genres.js';
import { sniffImage } from './apev2.js';

/** @typedef {import('./bytes.js').ByteSource} ByteSource */
/** @typedef {import('./model.js').Tags} Tags */
/** @typedef {import('./model.js').Tech} Tech */

const MAX_MOOV = 64 * 1024 * 1024;
const ILST = /** @type {Record<string, string>} */ ({
  '©nam': 'TITLE', '©ART': 'ARTIST', aART: 'ALBUMARTIST', '©alb': 'ALBUM', '©day': 'DATE',
  '©gen': 'GENRE', '©wrt': 'COMPOSER', '©cmt': 'COMMENT', '©lyr': 'LYRICS', sonm: 'TITLESORT',
  soar: 'ARTISTSORT', soal: 'ALBUMSORT', soaa: 'ALBUMARTISTSORT', soco: 'COMPOSERSORT',
  '©con': 'CONDUCTOR', '©pub': 'LABEL',
});

/** @param {Uint8Array} b @param {number} o @param {number} end */
function* atoms(b, o, end) {
  while (o + 8 <= end) {
    let size = u32be(b, o);
    const type = ascii(b, o + 4, 4);
    let hdr = 8;
    if (size === 1) (size = u64be(b, o + 8)), (hdr = 16);
    else if (size === 0) size = end - o;
    if (size < hdr || o + size > end) return;
    yield { type, start: o + hdr, end: o + size };
    o += size;
  }
}

/** @param {Uint8Array} b @param {number} o @param {number} end @param {string[]} path */
function find(b, o, end, path) {
  for (const a of atoms(b, o, end)) {
    if (a.type !== path[0]) continue;
    if (path.length === 1) return a;
    let s = a.start;
    if (a.type === 'meta' && ascii(b, a.start + 4, 4) !== 'hdlr') s += 4; /* full box */
    if (a.type === 'stsd') s += 8;
    const r = find(b, s, a.end, path.slice(1));
    if (r) return r;
  }
  return null;
}

/**
 * @param {ByteSource} src @param {Tags} t @param {{pictures?: boolean}} opt
 * @returns {Promise<Tech | null>}
 */
export async function readMp4(src, t, opt) {
  let o = 0;
  let mdat = 0;
  /** @type {Uint8Array | null} */
  let moov = null;
  while (o + 8 <= src.size) {
    const h = await src.read(o, 16);
    let size = u32be(h, 0);
    const type = ascii(h, 4, 4);
    if (size === 1) size = u64be(h, 8);
    else if (size === 0) size = src.size - o;
    if (size < 8) break;
    if (type === 'mdat') mdat += size;
    if (type === 'moov') {
      if (size > MAX_MOOV) return null;
      moov = await src.read(o, size);
    }
    o += size;
  }
  if (!moov) return null;
  const end = moov.length;
  /** @type {Tech} */
  const tech = { container: 'mp4', codec: 'aac', lossless: false, duration: 0 };
  const mvhd = find(moov, 8, end, ['mvhd']);
  if (mvhd) tech.duration = timeOf(moov, mvhd.start);
  for (const trak of atoms(moov, 8, end)) {
    if (trak.type !== 'trak') continue;
    const hdlr = find(moov, trak.start, trak.end, ['mdia', 'hdlr']);
    if (!hdlr || ascii(moov, hdlr.start + 8, 4) !== 'soun') continue;
    const mdhd = find(moov, trak.start, trak.end, ['mdia', 'mdhd']);
    if (mdhd) tech.duration = timeOf(moov, mdhd.start) || tech.duration;
    const stsd = find(moov, trak.start, trak.end, ['mdia', 'minf', 'stbl', 'stsd']);
    if (stsd) sampleEntry(moov, stsd.start + 8, stsd.end, tech);
    break;
  }
  if (!tech.bitrate && tech.duration && mdat) tech.bitrate = Math.round((mdat * 8) / tech.duration);
  const ilst = find(moov, 8, end, ['udta', 'meta', 'ilst']) || find(moov, 8, end, ['meta', 'ilst']);
  if (ilst) {
    try {
      items(moov, ilst.start, ilst.end, t, opt);
    } catch {
      /* a broken item keeps the stream info and the items before it */
    }
  }
  return tech;
}

/** duration in seconds of an mvhd/mdhd full box @param {Uint8Array} b @param {number} o */
function timeOf(b, o) {
  const v1 = b[o] === 1;
  const scale = u32be(b, o + (v1 ? 20 : 12));
  const dur = v1 ? u64be(b, o + 24) : u32be(b, o + 16);
  return scale && dur !== 0xffffffff ? dur / scale : 0;
}

/** @param {Uint8Array} b @param {number} o @param {number} end @param {Tech} tech */
function sampleEntry(b, o, end, tech) {
  for (const e of atoms(b, o, end)) {
    const four = e.type;
    tech.codec = four === 'mp4a' ? 'aac' : four === 'alac' ? 'alac' : four === 'fLaC' ? 'flac' : four === 'Opus' ? 'opus' : four.trim().toLowerCase();
    tech.lossless = tech.codec === 'alac' || tech.codec === 'flac';
    tech.channels = u16be(b, e.start + 16);
    tech.bitDepth = u16be(b, e.start + 18) || undefined;
    tech.sampleRate = u16be(b, e.start + 24);
    const ver = u16be(b, e.start + 8);
    const kids = e.start + 28 + (ver === 1 ? 16 : ver === 2 ? 36 : 0);
    const alac = find(b, kids, e.end, ['alac']);
    if (alac && alac.end - alac.start >= 28) {
      const c = alac.start + 4;
      tech.bitDepth = b[c + 5];
      tech.channels = b[c + 9];
      tech.bitrate = u32be(b, c + 16) || undefined;
      tech.sampleRate = u32be(b, c + 20);
    }
    if (!tech.lossless) tech.bitDepth = undefined;
    const esds = find(b, kids, e.end, ['esds']);
    if (esds) {
      const i = b.subarray(esds.start, esds.end).indexOf(0x04, 4);
      /* DecoderConfigDescriptor: tag, length (1-4 bytes), objectType, streamType, buffer(3), max(4), avg(4) */
      if (i > 0) {
        let p = esds.start + i + 1;
        while (b[p] & 0x80) p++;
        const avg = u32be(b, p + 1 + 2 + 3 + 4);
        if (avg) tech.bitrate = avg;
        if (b[p + 1] === 0x6b || b[p + 1] === 0x69) tech.codec = 'mp3';
      }
    }
    return;
  }
}

/** @param {Uint8Array} b @param {number} o @param {number} end @param {Tags} t @param {{pictures?: boolean}} opt */
function items(b, o, end, t, opt) {
  addFormat(t, 'mp4');
  for (const it of atoms(b, o, end)) {
    let name = it.type;
    if (name === '----') {
      const n = find(b, it.start, it.end, ['name']);
      name = n ? decode(b.subarray(n.start + 4, n.end), 'utf8') : '';
    }
    for (const d of atoms(b, it.start, it.end)) {
      if (d.type !== 'data') continue;
      const kind = u32be(b, d.start) & 0xffffff;
      const v = b.subarray(d.start + 8, d.end);
      if (name === 'trkn' || name === 'disk') {
        if (v.length < 6) continue;
        const [no, total] = [u16be(v, 2), u16be(v, 4)];
        if (name === 'trkn') (t.trackNo ??= no || undefined), (t.trackTotal ??= total || undefined);
        else (t.discNo ??= no || undefined), (t.discTotal ??= total || undefined);
      } else if (name === 'covr') {
        if (opt.pictures) t.pictures.push({ type: 3, mime: kind === 14 ? 'image/png' : sniffImage(v), data: v.slice() });
      } else if (name === 'tmpo' && v.length >= 2) setField(t, 'BPM', String(u16be(v, 0)));
      else if (name === 'cpil') t.compilation ??= v[0] === 1;
      else if (name === 'gnre' && v.length >= 2) setField(t, 'GENRE', GENRES[u16be(v, 0) - 1] || '');
      else if (kind === 1) setField(t, ILST[name] || name, decode(v, 'utf8'));
    }
  }
}

/** True when the head looks like an ISO base media file. @param {Uint8Array} head */
export const isMp4 = (head) => startsWith(head, 'ftyp', 4);
