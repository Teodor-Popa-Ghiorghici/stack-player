/* A FLAC file with real audio, written without an encoder: every frame uses VERBATIM
   subframes (the samples stored as they are), which any decoder reads. The perf probes need
   playable FLAC (the format audiophiles use) on Windows runners too, where there is only the
   decode-only FFmpeg. 16-bit stereo, 4096-sample blocks. */

const BLOCK = 4096;

/** @param {Uint8Array} b @param {number} poly @param {number} width */
function crc(b, poly, width) {
  let c = 0;
  const top = 1 << (width - 1);
  const mask = (1 << width) - 1;
  for (const byte of b) {
    c ^= width === 8 ? byte : byte << 8;
    for (let i = 0; i < 8; i++) c = c & top ? ((c << 1) ^ poly) & mask : (c << 1) & mask;
  }
  return c;
}
export const crc8 = (/** @type {Uint8Array} */ b) => crc(b, 0x07, 8);
export const crc16 = (/** @type {Uint8Array} */ b) => crc(b, 0x8005, 16);

/** UTF-8 style frame number. @param {number} n */
function utf8(n) {
  if (n < 0x80) return [n];
  /* only block counts up to a few thousand are needed: two or three bytes */
  if (n < 0x800) return [0xc0 | (n >> 6), 0x80 | (n & 63)];
  return [0xe0 | (n >> 12), 0x80 | ((n >> 6) & 63), 0x80 | (n & 63)];
}

/**
 * @param {Int16Array[]} channels two channels of 16-bit samples at 44.1 kHz
 * @returns {Buffer}
 */
export function writeFlac16(channels) {
  const rate = 44100;
  const blocks = Math.ceil(channels[0].length / BLOCK);
  const total = blocks * BLOCK;
  const info = Buffer.alloc(34);
  info.writeUInt16BE(BLOCK, 0);
  info.writeUInt16BE(BLOCK, 2);
  /* 20 bits rate, 3 bits channels-1, 5 bits bps-1, 36 bits samples */
  const packed = (BigInt(rate) << 44n) | (1n << 41n) | (15n << 36n) | BigInt(total);
  info.writeBigUInt64BE(packed, 10);
  /** @type {Buffer[]} */
  const frames = [];
  for (let f = 0; f < blocks; f++) {
    /* sync, fixed block size; block 4096 (code 12), 44.1 kHz (code 9); independent stereo, 16 bit */
    const h = Buffer.from([0xff, 0xf8, (12 << 4) | 9, (1 << 4) | (4 << 1), ...utf8(f)]);
    const hdr = Buffer.concat([h, Buffer.from([crc8(h)])]);
    const body = Buffer.alloc(2 * (1 + BLOCK * 2));
    let o = 0;
    for (const ch of channels) {
      body[o++] = 0x02; /* subframe: verbatim, no wasted bits */
      for (let i = 0; i < BLOCK; i++) {
        body.writeInt16BE(ch[f * BLOCK + i] || 0, o);
        o += 2;
      }
    }
    const frame = Buffer.concat([hdr, body]);
    const tail = Buffer.alloc(2);
    tail.writeUInt16BE(crc16(frame));
    frames.push(frame, tail);
  }
  /* a seek table, as the flac tool writes one: without it every -ss searches the file */
  const frameBytes = frames[0].length + 2;
  const points = [];
  for (let f = 0; f < blocks; f += 4) {
    const p = Buffer.alloc(18);
    p.writeBigUInt64BE(BigInt(f * BLOCK), 0);
    p.writeBigUInt64BE(BigInt(f * frameBytes), 8);
    p.writeUInt16BE(BLOCK, 16);
    points.push(p);
  }
  const table = Buffer.concat([Buffer.from([0x83, 0, 0, 0]), ...points]);
  table.writeUIntBE(points.length * 18, 1, 3);
  info.writeUIntBE(frameBytes, 4, 3);
  info.writeUIntBE(frameBytes, 7, 3);
  const head = Buffer.concat([Buffer.from('fLaC'), Buffer.from([0x00, 0, 0, 34]), info, table]);
  return Buffer.concat([head, ...frames]);
}
