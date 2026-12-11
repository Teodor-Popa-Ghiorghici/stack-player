/* More in-memory builders (see testkit.js): Ogg, MP4, WAV, AIFF, WavPack, Monkey's. */
import { cat, latin1, utf8, be16, be32, le16, le32, vorbisComment, streaminfo } from './testkit.js';

/* ---------- Ogg ---------- */

const CRC = new Uint32Array(256).map((_, i) => {
  let r = i << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
/** @param {Uint8Array} b */
function crc(b) {
  let c = 0;
  for (const x of b) c = ((c << 8) ^ CRC[((c >>> 24) ^ x) & 255]) >>> 0;
  return c;
}
/** @param {number} n */
const le64 = (n) => [...le32(n >>> 0), ...le32(Math.floor(n / 2 ** 32))];

/** One page holding whole packets. @param {Uint8Array[]} packets @param {number} granule @param {number} seq @param {number} type */
function page(packets, granule, seq, type) {
  const segs = packets.flatMap((p) => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]);
  const p = cat('OggS', [0, type], le64(granule), le32(0x5354), le32(seq), le32(0), [segs.length], segs, ...packets);
  p.set(le32(crc(p)), 22);
  return p;
}

/** @param {{codec?: 'vorbis' | 'opus' | 'flac', rate?: number, channels?: number, granule?: number, preSkip?: number, comments?: Record<string, string | string[]>}} [o] */
export function ogg(o = {}) {
  const codec = o.codec ?? 'vorbis';
  const ch = o.channels ?? 2;
  const rate = o.rate ?? (codec === 'opus' ? 48000 : 44100);
  const comments = vorbisComment(o.comments || {});
  let id, tags;
  if (codec === 'vorbis') {
    id = cat([1], 'vorbis', le32(0), [ch], le32(rate), le32(0), le32(160000), le32(0), [0xb8, 1]);
    tags = cat([3], 'vorbis', comments, [1]);
  } else if (codec === 'opus') {
    id = cat('OpusHead', [1, ch], le16(o.preSkip ?? 312), le32(rate), le16(0), [0]);
    tags = cat('OpusTags', comments);
  } else {
    id = cat([0x7f], 'FLAC', [1, 0], be16(1), 'fLaC', [0, 0, 0, 34], streaminfo({ rate, channels: ch }));
    tags = cat([0x84, ...be32(comments.length).slice(1)], comments);
  }
  const g = o.granule ?? rate * 3;
  return cat(page([id], 0, 0, 2), page([tags], 0, 1, 0), page([new Uint8Array(100)], Math.floor(g / 2), 2, 0), page([new Uint8Array(100)], g, 3, 4));
}

/* ---------- MP4 ---------- */

/** @param {string} type @param {...(Uint8Array | number[] | string)} body */
export const atom = (type, ...body) => {
  const b = cat(...body);
  return cat(be32(b.length + 8), type, b);
};
/** @param {number} kind @param {Uint8Array | number[] | string} v */
const data = (kind, v) => atom('data', be32(kind), be32(0), typeof v === 'string' ? utf8(v) : v);

/**
 * @param {{codec?: 'aac' | 'alac', rate?: number, seconds?: number, items?: Record<string, string>, track?: [number, number], freeform?: Record<string, string>, cover?: Uint8Array, moovFirst?: boolean}} [o]
 */
export function mp4(o = {}) {
  const rate = o.rate ?? 44100;
  const dur = Math.round((o.seconds ?? 3) * rate);
  const mvhd = atom('mvhd', [0, 0, 0, 0], be32(0), be32(0), be32(1000), be32(Math.round((o.seconds ?? 3) * 1000)), new Uint8Array(80));
  const mdhd = atom('mdhd', [0, 0, 0, 0], be32(0), be32(0), be32(rate), be32(dur), be16(0), be16(0));
  const hdlr = atom('hdlr', [0, 0, 0, 0], be32(0), 'soun', new Uint8Array(12), [0]);
  const base = (/** @type {string} */ t, /** @type {(Uint8Array | number[])[]} */ ...kids) =>
    atom(t, new Uint8Array(6), be16(1), be16(0), be16(0), be32(0), be16(2), be16(16), be16(0), be16(0), be16(rate), be16(0), ...kids);
  const entry =
    o.codec === 'alac'
      ? base('alac', atom('alac', [0, 0, 0, 0], be32(4096), [0, 24, 40, 10, 14, 2], be16(255), be32(0), be32(2000000), be32(rate)))
      : base('mp4a', atom('esds', [0, 0, 0, 0], [3, 25], be16(0), [0], [4, 17, 0x40, 0x15], [0, 0, 0], be32(256000), be32(256000), [5, 2, 0x12, 0x10], [6, 1, 2]));
  const stsd = atom('stsd', [0, 0, 0, 0], be32(1), entry);
  const trak = atom('trak', atom('mdia', mdhd, hdlr, atom('minf', atom('stbl', stsd))));
  const items = Object.entries(o.items || {}).map(([k, v]) => atom(k, data(1, v)));
  if (o.track) items.push(atom('trkn', data(0, [0, 0, ...be16(o.track[0]), ...be16(o.track[1]), 0, 0])));
  for (const [k, v] of Object.entries(o.freeform || {}))
    items.push(atom('----', atom('mean', [0, 0, 0, 0], 'com.apple.iTunes'), atom('name', [0, 0, 0, 0], k), data(1, v)));
  if (o.cover) items.push(atom('covr', data(14, o.cover)));
  const meta = atom('meta', [0, 0, 0, 0], atom('hdlr', [0, 0, 0, 0], be32(0), 'mdir', new Uint8Array(13)), atom('ilst', ...items));
  const moov = atom('moov', mvhd, trak, atom('udta', meta));
  const ftyp = atom('ftyp', 'M4A ', be32(0), 'M4A isom');
  const mdat = atom('mdat', new Uint8Array(2000));
  return o.moovFirst ? cat(ftyp, moov, mdat) : cat(ftyp, mdat, moov);
}

/* ---------- WAV / AIFF ---------- */

/** @param {{rate?: number, bits?: number, channels?: number, seconds?: number, info?: Record<string, string>, id3?: Uint8Array}} [o] */
export function wav(o = {}) {
  const rate = o.rate ?? 44100;
  const ch = o.channels ?? 2;
  const bits = o.bits ?? 16;
  const align = (ch * bits) / 8;
  const n = Math.round((o.seconds ?? 0.5) * rate) * align;
  const chunk = (/** @type {string} */ id, /** @type {Uint8Array} */ b) => cat(id, le32(b.length), b, b.length & 1 ? [0] : []);
  const parts = [chunk('fmt ', cat(le16(1), le16(ch), le32(rate), le32(rate * align), le16(align), le16(bits))), chunk('data', new Uint8Array(n))];
  if (o.info) parts.push(chunk('LIST', cat('INFO', ...Object.entries(o.info).map(([k, v]) => chunk(k, cat(utf8(v), [0]))))));
  if (o.id3) parts.push(chunk('id3 ', o.id3));
  const body = cat('WAVE', ...parts);
  return cat('RIFF', le32(body.length), body);
}

/** @param {number} rate 80-bit extended float of an integer rate */
function f80(rate) {
  let e = 16383 + 31;
  let m = rate;
  while (m < 0x80000000) (m *= 2), e--;
  return cat(be16(e), be32(m >>> 0), be32(0));
}

/** @param {{rate?: number, bits?: number, channels?: number, seconds?: number, id3?: Uint8Array, aifc?: boolean, name?: string}} [o] */
export function aiff(o = {}) {
  const rate = o.rate ?? 48000;
  const ch = o.channels ?? 2;
  const bits = o.bits ?? 24;
  const frames = Math.round((o.seconds ?? 0.5) * rate);
  const chunk = (/** @type {string} */ id, /** @type {Uint8Array} */ b) => cat(id, be32(b.length), b, b.length & 1 ? [0] : []);
  const comm = cat(be16(ch), be32(frames), be16(bits), f80(rate), o.aifc ? cat('sowt', [0]) : []);
  const parts = [chunk('COMM', comm), chunk('SSND', new Uint8Array(8 + 64))];
  if (o.name) parts.push(chunk('NAME', latin1(o.name)));
  if (o.id3) parts.push(chunk('ID3 ', o.id3));
  const body = cat(o.aifc ? 'AIFC' : 'AIFF', ...parts);
  return cat('FORM', be32(body.length), body);
}

/* ---------- WavPack / Monkey's ---------- */

/** @param {{rate?: number, samples?: number, mono?: boolean, bits?: number, tail?: Uint8Array}} [o] */
export function wavpack(o = {}) {
  const idx = [6000, 8000, 9600, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 64000, 88200, 96000, 192000].indexOf(o.rate ?? 44100);
  const flags = ((o.bits ?? 16) / 8 - 1) | (o.mono ? 4 : 0) | (idx << 23) | 0x1800;
  const block = cat('wvpk', le32(24 + 64), le16(0x410), [0, 0], le32(o.samples ?? 88200), le32(0), le32(o.samples ?? 88200), le32(flags), le32(0), new Uint8Array(64));
  return cat(block, o.tail || []);
}

/** @param {{rate?: number, frames?: number, finalBlocks?: number, tail?: Uint8Array}} [o] new (3.98+) layout */
export function monkeys(o = {}) {
  const desc = cat('MAC ', le16(3990), le16(0), le32(52), le32(24), le32(0), le32(0), le32(0), le32(0), le32(0), new Uint8Array(16));
  const hdr = cat(le16(2000), le16(0), le32(73728), le32(o.finalBlocks ?? 14472), le32(o.frames ?? 2), le16(16), le16(2), le32(o.rate ?? 44100));
  return cat(desc, hdr, new Uint8Array(128), o.tail || []);
}
