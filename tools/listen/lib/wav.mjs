/* WAV read/write for the listen harness and fixture generators. Pure: bytes in, samples out.
   Integer PCM maps to float as x / 2^(bits-1), the same convention ffmpeg and Chromium use,
   so lossless decodes null to exactly zero. */

/** @typedef {{sampleRate: number, channels: Float32Array[]}} Audio */
/** @typedef {'s16' | 's24' | 's32' | 'f32'} SampleFormat */

const BITS = { s16: 16, s24: 24, s32: 32, f32: 32 };

/**
 * @param {Audio} audio
 * @param {SampleFormat} [format]
 * @returns {Buffer}
 */
export function encodeWav({ sampleRate, channels }, format = 'f32') {
  const nch = channels.length;
  const frames = nch ? channels[0].length : 0;
  const bits = BITS[format];
  const bps = bits / 8;
  const data = frames * nch * bps;
  const buf = Buffer.alloc(44 + data);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + data, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(format === 'f32' ? 3 : 1, 20);
  buf.writeUInt16LE(nch, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * nch * bps, 28);
  buf.writeUInt16LE(nch * bps, 32);
  buf.writeUInt16LE(bits, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(data, 40);
  let o = 44;
  const scale = 2 ** (bits - 1);
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nch; c++) {
      const x = channels[c][i];
      if (format === 'f32') buf.writeFloatLE(x, o);
      else {
        const v = Math.max(-scale, Math.min(scale - 1, Math.round(x * scale)));
        if (bits === 16) buf.writeInt16LE(v, o);
        else if (bits === 24) buf.writeIntLE(v, o, 3);
        else buf.writeInt32LE(v, o);
      }
      o += bps;
    }
  }
  return buf;
}

/**
 * @param {Uint8Array} bytes
 * @returns {Audio & {bitDepth: number, float: boolean}}
 */
export function decodeWav(bytes) {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE')
    throw new Error('not a RIFF/WAVE file');
  let o = 12;
  /** @type {{tag: number, nch: number, sampleRate: number, bits: number} | null} */
  let fmt = null;
  while (o + 8 <= buf.length) {
    const id = buf.toString('ascii', o, o + 4);
    let size = buf.readUInt32LE(o + 4);
    const body = o + 8;
    if (id === 'fmt ') {
      let tag = buf.readUInt16LE(body);
      if (tag === 0xfffe) tag = buf.readUInt16LE(body + 24); /* WAVE_FORMAT_EXTENSIBLE */
      fmt = {
        tag,
        nch: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      if (!fmt) throw new Error('data chunk before fmt chunk');
      /* ffmpeg writing to a pipe leaves the size at 0 or 0xffffffff */
      if (size === 0 || size === 0xffffffff || body + size > buf.length) size = buf.length - body;
      return readPcm(buf, body, size, fmt);
    }
    o = body + size + (size & 1);
  }
  throw new Error('no data chunk');
}

/**
 * @param {Buffer} buf @param {number} at @param {number} size
 * @param {{tag: number, nch: number, sampleRate: number, bits: number}} f
 */
function readPcm(buf, at, size, f) {
  const float = f.tag === 3;
  if (!float && f.tag !== 1) throw new Error(`unsupported WAV format tag ${f.tag}`);
  const bps = f.bits / 8;
  const frames = Math.floor(size / (bps * f.nch));
  const channels = Array.from({ length: f.nch }, () => new Float32Array(frames));
  const scale = 2 ** (f.bits - 1);
  let o = at;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < f.nch; c++) {
      let x;
      if (float) x = f.bits === 64 ? buf.readDoubleLE(o) : buf.readFloatLE(o);
      else if (f.bits === 8) x = (buf[o] - 128) / 128;
      else if (f.bits === 16) x = buf.readInt16LE(o) / scale;
      else if (f.bits === 24) x = buf.readIntLE(o, 3) / scale;
      else x = buf.readInt32LE(o) / scale;
      channels[c][i] = x;
      o += bps;
    }
  }
  return { sampleRate: f.sampleRate, channels, bitDepth: f.bits, float };
}
