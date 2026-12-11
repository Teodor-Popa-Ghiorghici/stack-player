/* Exact length of an MP4/M4A audio track. FFmpeg skips the encoder delay that the edit
   list names but keeps the end padding of the last AAC frame (up to 1023 samples), which
   breaks gapless joins. The true length is the media duration minus that delay, or the
   iTunSMPB tag's sample count when the file has one (docs/decisions/009). */
import { open } from 'node:fs/promises';

/**
 * @typedef {{timescale: number, frames: number, skip: number}} Mp4Trim
 *   frames: samples to play in `timescale` units (the codec rate); skip: samples to drop at
 *   the start that FFmpeg does not drop itself
 */

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'udta', 'ilst']);

/** @param {Uint8Array} b @param {number} o */
const tag = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

/**
 * Calls fn(type, start, end, contentStart) for every box under [from, to), depth first.
 * @param {Uint8Array} b @param {number} from @param {number} to
 * @param {(type: string, s: number, e: number, c: number, path: string[]) => void} fn @param {string[]} [path]
 */
function walk(b, from, to, fn, path = []) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let o = from;
  while (o + 8 <= to) {
    let size = v.getUint32(o);
    const type = tag(b, o + 4);
    let h = 8;
    if (size === 1) {
      size = Number(v.getBigUint64(o + 8));
      h = 16;
    } else if (size === 0) size = to - o;
    if (size < h || o + size > to) return;
    fn(type, o, o + size, o + h, path);
    if (CONTAINERS.has(type)) walk(b, o + h, o + size, fn, [...path, type]);
    else if (type === 'meta') walk(b, o + h + 4, o + size, fn, [...path, type]);
    else if (type === '----') walk(b, o + h, o + size, fn, [...path, type]);
    o += size;
  }
}

/** @param {string} s  "00000000 00000840 000001CA 00000000000F..." */
export function parseItunSmpb(s) {
  const f = s.trim().split(/\s+/).map((x) => parseInt(x, 16));
  if (f.length < 4 || f.slice(1, 4).some((x) => !Number.isFinite(x))) return null;
  return { priming: f[1], padding: f[2], total: f[3] };
}

/**
 * @param {Uint8Array} moov  the whole moov box (or a buffer that contains it)
 * @returns {Mp4Trim | null}
 */
export function trimFromMoov(moov) {
  const v = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  /** @type {{ts: number, dur: number, handler: string, media: number | null, seg: number}[]} */
  const traks = [];
  let movieTs = 0;
  /** @type {string | null} */
  let smpb = null;
  /** @type {string | null} */
  let freeName = null;
  walk(moov, 0, moov.length, (type, s, e, c, path) => {
    const ver = moov[c];
    if (type === 'mvhd') movieTs = v.getUint32(c + (ver ? 20 : 12));
    else if (type === 'trak') traks.push({ ts: 0, dur: 0, handler: '', media: null, seg: 0 });
    const t = traks[traks.length - 1];
    if (!t) return;
    if (type === 'mdhd') {
      t.ts = v.getUint32(c + (ver ? 20 : 12));
      t.dur = ver ? Number(v.getBigUint64(c + 24)) : v.getUint32(c + 16);
    } else if (type === 'hdlr' && path[path.length - 1] === 'mdia') t.handler = tag(moov, c + 8);
    /* (minf may hold a data-handler hdlr too: only the media's own one names the kind) */
    else if (type === 'elst' && t.media === null) {
      const n = v.getUint32(c + 4);
      for (let i = 0; i < n; i++) {
        const p = c + 8 + i * (ver ? 20 : 12);
        const media = ver ? Number(v.getBigInt64(p + 8)) : v.getInt32(p + 4);
        if (media < 0) continue; /* an empty edit (a delay), not the track's own start */
        t.media = media;
        t.seg = ver ? Number(v.getBigUint64(p)) : v.getUint32(p);
        break;
      }
    } else if (type === 'name') freeName = new TextDecoder().decode(moov.subarray(c + 4, e));
    else if (type === 'data' && freeName === 'iTunSMPB') {
      smpb = new TextDecoder().decode(moov.subarray(c + 8, e));
      freeName = null;
    }
  });
  const a = traks.find((t) => t.handler === 'soun' && t.ts > 0);
  if (!a) return null;
  const tags = smpb ? parseItunSmpb(smpb) : null;
  if (tags && tags.total > 0) {
    /* FFmpeg already drops what the edit list skips; drop the rest of the tag's priming */
    return { timescale: a.ts, frames: tags.total, skip: Math.max(0, tags.priming - (a.media ?? 0)) };
  }
  if (a.media === null) return null;
  let frames = a.dur - a.media;
  /* the edit's own length is in movie units (often ms): only trust it when clearly shorter */
  if (movieTs > 0 && a.seg > 0) {
    const seg = Math.round((a.seg * a.ts) / movieTs);
    if (seg < frames - Math.ceil(a.ts / movieTs)) frames = seg;
  }
  return frames > 0 ? { timescale: a.ts, frames, skip: 0 } : null;
}

const MP4_EXT = /\.(m4a|m4b|mp4|m4p|mov|3gp|aac)$/i;

/** Reads the moov box of a file (start or end of the file) and trims from it. @param {string} path */
export async function readMp4Trim(path) {
  if (!MP4_EXT.test(path)) return null;
  const fh = await open(path, 'r').catch(() => null);
  if (!fh) return null;
  try {
    const { size } = await fh.stat();
    const head = Buffer.alloc(16);
    let o = 0;
    while (o + 8 <= size) {
      await fh.read(head, 0, 16, o);
      let len = head.readUInt32BE(0);
      const type = head.toString('latin1', 4, 8);
      if (len === 1) len = Number(head.readBigUInt64BE(8));
      else if (len === 0) len = size - o;
      if (len < 8) return null;
      if (type === 'moov') {
        if (len > 64e6) return null;
        const moov = Buffer.alloc(len);
        await fh.read(moov, 0, len, o);
        return trimFromMoov(moov);
      }
      o += len;
    }
    return null;
  } finally {
    await fh.close();
  }
}
