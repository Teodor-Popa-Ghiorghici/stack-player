/* Cheap header reads for WAV and FLAC so a track opened before the library (B05) has a
   duration and format. Other formats return {} and get real tags from B05's scanner. */
import { open } from 'node:fs/promises';

/** @typedef {{duration?: number, sampleRate?: number, bitDepth?: number, channels?: number, codec?: string}} Probe */

/** @param {string} path @returns {Promise<Probe>} */
export async function probe(path) {
  let fh;
  try {
    fh = await open(path, 'r');
    const buf = Buffer.alloc(64 * 1024);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    return probeBuffer(buf.subarray(0, bytesRead));
  } catch {
    return {};
  } finally {
    await fh?.close();
  }
}

/** Pure, for tests. @param {Buffer} b @returns {Probe} */
export function probeBuffer(b) {
  if (
    b.length >= 12 &&
    b.toString('latin1', 0, 4) === 'RIFF' &&
    b.toString('latin1', 8, 12) === 'WAVE'
  )
    return wav(b);
  if (b.length >= 42 && b.toString('latin1', 0, 4) === 'fLaC') return flac(b);
  return {};
}

/** @param {Buffer} b */
function wav(b) {
  let off = 12;
  /** @type {Probe} */
  const out = { codec: 'wav' };
  let byteRate = 0;
  while (off + 8 <= b.length) {
    const id = b.toString('latin1', off, off + 4);
    const size = b.readUInt32LE(off + 4);
    if (id === 'fmt ' && off + 24 <= b.length) {
      out.channels = b.readUInt16LE(off + 10);
      out.sampleRate = b.readUInt32LE(off + 12);
      byteRate = b.readUInt32LE(off + 16);
      out.bitDepth = b.readUInt16LE(off + 22);
    } else if (id === 'data') {
      if (byteRate > 0) out.duration = size / byteRate;
      break;
    }
    off += 8 + size + (size & 1);
  }
  return out;
}

/** @param {Buffer} b */
function flac(b) {
  /* STREAMINFO is always the first metadata block: 4-byte header, then 34 bytes */
  const s = 8;
  const sampleRate = (b[s + 10] << 12) | (b[s + 11] << 4) | (b[s + 12] >> 4);
  const channels = ((b[s + 12] >> 1) & 0x7) + 1;
  const bitDepth = (((b[s + 12] & 1) << 4) | (b[s + 13] >> 4)) + 1;
  const total = (b[s + 13] & 0xf) * 2 ** 32 + b.readUInt32BE(s + 14);
  /** @type {Probe} */
  const out = { codec: 'flac', sampleRate, channels, bitDepth };
  if (sampleRate > 0 && total > 0) out.duration = total / sampleRate;
  return out;
}
