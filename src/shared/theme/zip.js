/* A .stacktheme is a zip. Writing is "stored" only (no compression, fixed 1980 dates), so
   the same theme always makes the same bytes. Reading takes stored and deflate entries;
   the caller hands in inflate (Node's zlib in main), so this stays pure. Sizes are
   checked from the directory before anything is inflated: a zip bomb stops there. */

/** @typedef {{name: string, bytes: Uint8Array}} Entry */

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
/** @param {Uint8Array} b */
export function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const enc = new TextEncoder();
const DOS_DATE = (0 << 9) | (1 << 5) | 1; /* 1980-01-01 */

/** @param {Entry[]} entries @returns {Uint8Array} */
export function writeZip(entries) {
  const parts = [], central = [];
  let off = 0;
  for (const e of entries) {
    const name = enc.encode(e.name), crc = crc32(e.bytes), n = e.bytes.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, DOS_DATE, true); h.setUint32(14, crc, true);
    h.setUint32(18, n, true); h.setUint32(22, n, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, e.bytes);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, DOS_DATE, true); c.setUint32(16, crc, true);
    c.setUint32(20, n, true); c.setUint32(24, n, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + n;
  }
  const cSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, cSize, true); end.setUint32(16, off, true);
  return concat([...parts, ...central, new Uint8Array(end.buffer)]);
}

/** @param {Uint8Array[]} parts */
function concat(parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export class ZipError extends Error {
  /** @param {string} code @param {Record<string, string | number>} [params] */
  constructor(code, params) { super(code); this.code = code; this.params = params || {}; }
}

/**
 * @param {Uint8Array} bytes
 * @param {{inflate: (raw: Uint8Array, size: number) => Uint8Array, maxEntries?: number, maxTotal?: number, maxEntry?: (name: string) => number}} o
 * @returns {Entry[]}
 */
export function readZip(bytes, o) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let e = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new ZipError('not-zip');
  const count = dv.getUint16(e + 10, true), cOff = dv.getUint32(e + 16, true);
  if (count > (o.maxEntries ?? 32)) throw new ZipError('too-many', { max: o.maxEntries ?? 32 });
  const dec = new TextDecoder('utf-8', { fatal: true });
  /** @type {Entry[]} */
  const out = [];
  let p = cOff, total = 0;
  for (let k = 0; k < count; k++) {
    if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) throw new ZipError('not-zip');
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true), cSize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
    const nLen = dv.getUint16(p + 28, true), xLen = dv.getUint16(p + 30, true), mLen = dv.getUint16(p + 32, true);
    const lOff = dv.getUint32(p + 42, true);
    let name;
    try { name = dec.decode(bytes.subarray(p + 46, p + 46 + nLen)); } catch { throw new ZipError('bad-name'); }
    p += 46 + nLen + xLen + mLen;
    if (name.endsWith('/')) continue;
    if (flags & 1) throw new ZipError('encrypted', { name });
    const cap = o.maxEntry ? o.maxEntry(name) : Infinity;
    total += size;
    if (size > cap) throw new ZipError('entry-too-large', { name, max: cap });
    if (total > (o.maxTotal ?? Infinity)) throw new ZipError('too-large', { max: o.maxTotal ?? 0 });
    if (lOff + 30 > bytes.length || dv.getUint32(lOff, true) !== 0x04034b50) throw new ZipError('not-zip');
    const data = lOff + 30 + dv.getUint16(lOff + 26, true) + dv.getUint16(lOff + 28, true);
    const raw = bytes.subarray(data, data + cSize);
    if (raw.length !== cSize) throw new ZipError('not-zip');
    let body;
    if (method === 0) body = raw.slice();
    else if (method === 8) body = o.inflate(raw, size);
    else throw new ZipError('method', { name });
    if (body.length !== size || crc32(body) !== crc) throw new ZipError('corrupt', { name });
    out.push({ name, bytes: body });
  }
  return out;
}
