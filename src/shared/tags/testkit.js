/* Builds small, valid-enough audio files in memory for tests and generated libraries:
   real headers and tags, silent or empty payloads. Never real music. */

const te = new TextEncoder();
/** @param {...(Uint8Array | number[] | string)} parts */
export function cat(...parts) {
  const bufs = parts.map((p) => (typeof p === 'string' ? latin1(p) : p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const out = new Uint8Array(bufs.reduce((a, b) => a + b.length, 0));
  let o = 0;
  for (const b of bufs) out.set(b, (o += b.length) - b.length);
  return out;
}
/** @param {string} s */
export const latin1 = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
export const utf8 = (/** @type {string} */ s) => te.encode(s);
/** @param {string} s UTF-16LE with BOM */
export function utf16(s) {
  const out = new Uint8Array(2 + s.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < s.length; i++) (out[2 + i * 2] = s.charCodeAt(i) & 255), (out[3 + i * 2] = s.charCodeAt(i) >> 8);
  return out;
}
export const be16 = (/** @type {number} */ n) => [(n >> 8) & 255, n & 255];
export const be24 = (/** @type {number} */ n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
export const be32 = (/** @type {number} */ n) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
export const le16 = (/** @type {number} */ n) => [n & 255, (n >> 8) & 255];
export const le32 = (/** @type {number} */ n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
export const ss32 = (/** @type {number} */ n) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];

/* ---------- ID3 ---------- */

/** text frame payload: encoding 3 (UTF-8) unless `enc` says otherwise */
/** @param {string} s @param {0 | 1 | 3} [enc] */
export const txt = (s, enc = 3) => cat([enc], enc === 1 ? utf16(s) : enc === 0 ? latin1(s) : utf8(s));

/**
 * @param {Array<[string, Uint8Array]>} frames
 * @param {{ver?: 2 | 3 | 4, pad?: number}} [o]
 */
export function id3v2(frames, o = {}) {
  const ver = o.ver ?? 4;
  const body = cat(
    ...frames.map(([id, d]) =>
      ver === 2
        ? cat(id, be24(d.length), d)
        : cat(id, ver === 4 ? ss32(d.length) : be32(d.length), [0, 0], d),
    ),
    new Uint8Array(o.pad ?? 0),
  );
  return cat('ID3', [ver, 0, 0], ss32(body.length), body);
}
/** @param {string} desc @param {string} value */
export const txxx = (desc, value) => cat([3], utf8(desc), [0], utf8(value));
/** @param {string} lang @param {string} desc @param {string} text */
export const comm = (lang, desc, text) => cat([3], lang, utf8(desc), [0], utf8(text));
/** @param {string} mime @param {Uint8Array} data */
export const apic = (mime, data) => cat([0], mime, [0], [3], [0], data);
/** @param {Array<[number, string]>} lines ms, text */
export const sylt = (lines) => cat([3], 'eng', [2, 1], [0], ...lines.map(([ms, s]) => cat(utf8(s), [0], be32(ms))));

/** @param {{title?: string, artist?: string, album?: string, year?: string, track?: number, genre?: number}} t */
export function id3v1(t) {
  const f = (/** @type {string | undefined} */ s, /** @type {number} */ n) => {
    const b = new Uint8Array(n);
    b.set(latin1((s || '').slice(0, n)));
    return b;
  };
  return cat('TAG', f(t.title, 30), f(t.artist, 30), f(t.album, 30), f(t.year, 4), f('', 28), [0, t.track || 0, t.genre ?? 255]);
}

/** APEv2 tag with header and footer. @param {Record<string, string | Uint8Array>} items */
export function apev2(items) {
  const body = cat(
    ...Object.entries(items).map(([k, v]) => {
      const bin = v instanceof Uint8Array;
      const d = bin ? v : utf8(v);
      return cat(le32(d.length), le32(bin ? 2 : 0), k, [0], d);
    }),
  );
  const n = Object.keys(items).length;
  const hf = (/** @type {number} */ flags) => cat('APETAGEX', le32(2000), le32(body.length + 32), le32(n), le32(flags), new Uint8Array(8));
  return cat(hf(0xa0000000), body, hf(0x80000000));
}

/* ---------- MPEG ---------- */

/**
 * MPEG-1 Layer III, 128 kbps, 44.1 kHz, stereo: 417-byte frames.
 * @param {{frames?: number, xing?: boolean, lame?: {delay: number, padding: number}, id3?: Uint8Array, tail?: Uint8Array}} [o]
 */
export function mp3(o = {}) {
  const n = o.frames ?? 40;
  const frame = () => {
    const f = new Uint8Array(417);
    f.set([0xff, 0xfb, 0x90, 0x00]);
    return f;
  };
  const first = frame();
  if (o.xing !== false) {
    first.set(cat('Xing', be32(o.lame ? 15 : 3), be32(n), be32(n * 417)), 36);
    if (o.lame) {
      const p = 36 + 16 + 100 + 4;
      first.set(latin1('LAME3.100'), p);
      const { delay, padding } = o.lame;
      first.set([delay >> 4, ((delay & 15) << 4) | (padding >> 8), padding & 255], p + 21);
    }
  }
  const frames = [first];
  for (let i = 1; i < n; i++) frames.push(frame());
  return cat(o.id3 || [], ...frames, o.tail || []);
}

/* ---------- FLAC ---------- */

/** @param {{rate?: number, bits?: number, channels?: number, samples?: number}} [o] */
export function streaminfo(o = {}) {
  const rate = o.rate ?? 44100;
  const ch = (o.channels ?? 2) - 1;
  const bps = (o.bits ?? 16) - 1;
  const s = o.samples ?? rate * 2;
  const hi = Math.floor(s / 2 ** 32);
  return cat(be16(4096), be16(4096), be24(0), be24(0), [rate >> 12, (rate >> 4) & 255, ((rate & 15) << 4) | (ch << 1) | (bps >> 4), ((bps & 15) << 4) | hi], be32(s >>> 0), new Uint8Array(16));
}
/** @param {Record<string, string | string[]>} c */
export function vorbisComment(c) {
  const list = Object.entries(c).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((x) => utf8(`${k}=${x}`)));
  const vendor = utf8('stack testkit');
  return cat(le32(vendor.length), vendor, le32(list.length), ...list.flatMap((b) => [le32(b.length), b]));
}
/** @param {string} mime @param {Uint8Array} data */
export const flacPicture = (mime, data) => cat(be32(3), be32(mime.length), mime, be32(0), be32(1), be32(1), be32(24), be32(0), be32(data.length), data);

/** @param {{rate?: number, bits?: number, channels?: number, samples?: number, comments?: Record<string, string | string[]>, picture?: Uint8Array, audio?: number}} [o] */
export function flac(o = {}) {
  /** @type {Array<[number, Uint8Array]>} */
  const blocks = [[0, streaminfo(o)]];
  if (o.comments) blocks.push([4, vorbisComment(o.comments)]);
  if (o.picture) blocks.push([6, flacPicture('image/png', o.picture)]);
  const meta = blocks.map(([type, b], i) => cat([type | (i === blocks.length - 1 ? 0x80 : 0)], be24(b.length), b));
  return cat('fLaC', ...meta, new Uint8Array(o.audio ?? 64));
}
