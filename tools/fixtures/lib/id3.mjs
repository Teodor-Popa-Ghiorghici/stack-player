/* A small ID3v2.4 writer: text frames, TXXX, COMM, USLT, SYLT and APIC, all UTF-8.
   ffmpeg cannot write SYLT (and its USLT support varies by version), so MP3 tag fixtures
   are encoded untagged and get this tag prepended. */

/** @param {number} n */
const syncsafe = (n) => Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
const utf8 = (/** @type {string} */ s) => Buffer.from(s, 'utf8');
const Z = Buffer.from([0]);
const ENC = Buffer.from([3]); /* UTF-8 */

/** @param {string} id @param {Buffer} body */
function frame(id, body) {
  return Buffer.concat([Buffer.from(id, 'latin1'), syncsafe(body.length), Buffer.from([0, 0]), body]);
}

/**
 * @typedef {{id: string, text?: string, desc?: string, lang?: string,
 *   lines?: {ms: number, text: string}[], mime?: string, data?: Uint8Array}} Id3Frame
 *   lines: SYLT entries; mime + data: APIC (front cover)
 */

/** @param {Id3Frame} f */
function encodeFrame(f) {
  const lang = Buffer.from((f.lang || 'eng').slice(0, 3), 'latin1');
  const desc = utf8(f.desc || '');
  switch (f.id) {
    case 'TXXX':
      return frame('TXXX', Buffer.concat([ENC, desc, Z, utf8(f.text || '')]));
    case 'COMM':
    case 'USLT':
      return frame(f.id, Buffer.concat([ENC, lang, desc, Z, utf8(f.text || '')]));
    case 'SYLT': {
      /* timestamp format 2 = milliseconds, content type 1 = lyrics */
      const parts = (f.lines || []).flatMap((l) => {
        const t = Buffer.alloc(4);
        t.writeUInt32BE(l.ms);
        return [utf8(l.text), Z, t];
      });
      return frame('SYLT', Buffer.concat([ENC, lang, Buffer.from([2, 1]), desc, Z, ...parts]));
    }
    case 'APIC':
      return frame(
        'APIC',
        Buffer.concat([ENC, Buffer.from(f.mime || 'image/jpeg', 'latin1'), Z, Buffer.from([3]), desc, Z, Buffer.from(f.data || [])]),
      );
    default:
      return frame(f.id, Buffer.concat([ENC, utf8(f.text || '')]));
  }
}

/**
 * @param {Id3Frame[]} frames
 * @param {number} [padding]
 * @returns {Buffer} a complete ID3v2.4 tag
 */
export function id3v2(frames, padding = 256) {
  const body = Buffer.concat([...frames.map(encodeFrame), Buffer.alloc(padding)]);
  return Buffer.concat([Buffer.from('ID3', 'latin1'), Buffer.from([4, 0, 0]), syncsafe(body.length), body]);
}

/**
 * Minimal reader for tests: frame ids and their raw bodies.
 * @param {Uint8Array} bytes @returns {{id: string, body: Buffer}[]}
 */
export function readId3Frames(bytes) {
  const b = Buffer.from(bytes);
  if (b.toString('latin1', 0, 3) !== 'ID3') return [];
  const size = (/** @type {number} */ o) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];
  const end = 10 + size(6);
  const out = [];
  for (let o = 10; o + 10 <= end && b[o] !== 0; ) {
    const n = size(o + 4);
    out.push({ id: b.toString('latin1', o, o + 4), body: b.subarray(o + 10, o + 10 + n) });
    o += 10 + n;
  }
  return out;
}
