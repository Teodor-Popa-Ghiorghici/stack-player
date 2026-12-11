/* Byte access for the tag readers. Readers never see a file, only a ByteSource, so the
   scanner can hand them a cached window over the head and tail of a file and a test can
   hand them a Uint8Array. Everything here is pure (no Node, no DOM). */

/**
 * @typedef {object} ByteSource
 * @property {number} size                                   total length in bytes
 * @property {(offset: number, length: number) => Promise<Uint8Array>} read
 *   may return fewer bytes than asked at the end of the source, never more
 */

/** @param {Uint8Array} buf @returns {ByteSource} */
export function memorySource(buf) {
  return {
    size: buf.length,
    read: async (o, n) => buf.subarray(Math.max(0, o), Math.max(0, Math.min(buf.length, o + n))),
  };
}

/**
 * Wraps a raw reader with a block cache so parsers can issue many tiny reads (atom and
 * chunk headers) while the disk sees few large ones. Counts the bytes actually read.
 * @param {number} size
 * @param {(offset: number, length: number) => Promise<Uint8Array>} rawRead
 * @param {number} [block]
 * @returns {ByteSource & {bytesRead: () => number}}
 */
export function cachedSource(size, rawRead, block = 65536) {
  /** @type {Map<number, Uint8Array>} */
  const blocks = new Map();
  let total = 0;
  /** @param {number} i */
  async function get(i) {
    let b = blocks.get(i);
    if (!b) {
      b = await rawRead(i * block, Math.min(block, size - i * block));
      total += b.length;
      if (blocks.size > 512) blocks.delete(/** @type {number} */ (blocks.keys().next().value));
      blocks.set(i, b);
    }
    return b;
  }
  return {
    size,
    bytesRead: () => total,
    async read(o, n) {
      o = Math.max(0, o);
      n = Math.max(0, Math.min(n, size - o));
      if (n === 0) return new Uint8Array(0);
      /* big reads (cover art, moov) bypass the cache */
      if (n > block * 4) {
        const b = await rawRead(o, n);
        total += b.length;
        return b;
      }
      const first = Math.floor(o / block);
      const last = Math.floor((o + n - 1) / block);
      if (first === last) {
        const b = await get(first);
        return b.subarray(o - first * block, o - first * block + n);
      }
      const out = new Uint8Array(n);
      let at = 0;
      for (let i = first; i <= last; i++) {
        const b = await get(i);
        const from = i === first ? o - first * block : 0;
        const part = b.subarray(from, Math.min(b.length, from + n - at));
        out.set(part, at);
        at += part.length;
      }
      return out.subarray(0, at);
    },
  };
}

const dec = {
  latin1: new TextDecoder('latin1'),
  utf8: new TextDecoder('utf-8'),
  utf16le: new TextDecoder('utf-16le'),
  utf16be: new TextDecoder('utf-16be'),
};

/** @param {Uint8Array} b @param {'latin1' | 'utf8' | 'utf16le' | 'utf16be'} enc */
export const decode = (b, enc) => dec[enc].decode(b);

/** @param {Uint8Array} b UTF-16 with optional BOM (little endian when absent) */
export function decodeUtf16(b) {
  if (b[0] === 0xfe && b[1] === 0xff) return dec.utf16be.decode(b.subarray(2));
  if (b[0] === 0xff && b[1] === 0xfe) return dec.utf16le.decode(b.subarray(2));
  return dec.utf16le.decode(b);
}

/** @param {Uint8Array} b @param {number} [o] @param {number} [n] */
export const ascii = (b, o = 0, n = b.length - o) => dec.latin1.decode(b.subarray(o, o + n));

/** @param {Uint8Array} b */
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** @param {Uint8Array} b @param {number} o */
export const u16be = (b, o) => (b[o] << 8) | b[o + 1];
/** @param {Uint8Array} b @param {number} o */
export const u16le = (b, o) => b[o] | (b[o + 1] << 8);
/** @param {Uint8Array} b @param {number} o */
export const u24be = (b, o) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
/* Out-of-range reads give 0 instead of throwing: a truncated field in a corrupt file
   must not cost the rest of its tags. Callers bound their loops by length anyway. */
/** @param {Uint8Array} b @param {number} o */
export const u32be = (b, o) => (o >= 0 && o + 4 <= b.length ? view(b).getUint32(o, false) : 0);
/** @param {Uint8Array} b @param {number} o */
export const u32le = (b, o) => (o >= 0 && o + 4 <= b.length ? view(b).getUint32(o, true) : 0);
/** @param {Uint8Array} b @param {number} o 64-bit as a Number (exact below 2^53) */
export const u64be = (b, o) => u32be(b, o) * 2 ** 32 + u32be(b, o + 4);
/** @param {Uint8Array} b @param {number} o */
export const u64le = (b, o) => u32le(b, o + 4) * 2 ** 32 + u32le(b, o);
/** @param {Uint8Array} b @param {number} o 28-bit syncsafe integer (ID3v2) */
export const syncsafe = (b, o) =>
  ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);

/** @param {Uint8Array} b @param {number} o IEEE 754 80-bit extended, big endian (AIFF rate) */
export function f80be(b, o) {
  const exp = ((b[o] & 0x7f) << 8) | b[o + 1];
  const hi = u32be(b, o + 2);
  const lo = u32be(b, o + 6);
  if (exp === 0 && hi === 0 && lo === 0) return 0;
  const v = (hi * 2 ** 32 + lo) * 2 ** (exp - 16383 - 63);
  return b[o] & 0x80 ? -v : v;
}

/** @param {Uint8Array} b @param {string} s @param {number} [o] */
export function startsWith(b, s, o = 0) {
  if (b.length < o + s.length) return false;
  for (let i = 0; i < s.length; i++) if (b[o + i] !== s.charCodeAt(i)) return false;
  return true;
}

/** @param {Uint8Array} b @param {string} s @param {number} [from] @returns {number} */
export function indexOf(b, s, from = 0) {
  const c0 = s.charCodeAt(0);
  for (let i = b.indexOf(c0, from); i !== -1 && i <= b.length - s.length; i = b.indexOf(c0, i + 1))
    if (startsWith(b, s, i)) return i;
  return -1;
}

/** @param {Uint8Array} b @param {string} s @returns {number} */
export function lastIndexOf(b, s) {
  for (let i = b.length - s.length; i >= 0; i--) if (startsWith(b, s, i)) return i;
  return -1;
}

/** Index of the first zero terminator (one byte, or two aligned bytes for UTF-16). */
/** @param {Uint8Array} b @param {number} o @param {boolean} wide */
export function zeroAt(b, o, wide) {
  if (!wide) {
    const i = b.indexOf(0, o);
    return i === -1 ? b.length : i;
  }
  for (let i = o; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return i;
  return b.length;
}

/** @param {string} b64 @returns {Uint8Array} */
export function fromBase64(b64) {
  const s = atob(b64.replace(/[^A-Za-z0-9+/=]/g, ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
