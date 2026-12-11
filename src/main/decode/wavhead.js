/* The WAV header FFmpeg writes before streaming float PCM to a pipe. Its sizes are
   unknown (0 or 0xFFFFFFFF) because a pipe cannot be rewound, so only the format and
   where the samples start are read. Pure. */

/**
 * @param {Uint8Array} b  the first bytes of the stream
 * @returns {{rate: number, channels: number, float: boolean, bits: number, dataAt: number} | null}
 *   null while more bytes are needed
 * @throws when the bytes are not a WAV stream
 */
export function parseWavHead(b) {
  if (b.length < 12) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (/** @type {number} */ o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('decoder output is not WAV');
  let o = 12;
  /** @type {{rate: number, channels: number, float: boolean, bits: number} | null} */
  let fmt = null;
  while (o + 8 <= b.length) {
    const id = tag(o);
    const size = v.getUint32(o + 4, true);
    if (id === 'data') {
      if (!fmt) throw new Error('WAV data before fmt');
      return { ...fmt, dataAt: o + 8 };
    }
    if (o + 8 + size > b.length) return null;
    if (id === 'fmt ') {
      let format = v.getUint16(o + 8, true);
      /* WAVE_FORMAT_EXTENSIBLE: the real format is the first two bytes of the sub-format GUID */
      if (format === 0xfffe && size >= 26) format = v.getUint16(o + 32, true);
      fmt = {
        channels: v.getUint16(o + 10, true),
        rate: v.getUint32(o + 12, true),
        bits: v.getUint16(o + 22, true),
        float: format === 3,
      };
    }
    o += 8 + size + (size & 1);
  }
  return null;
}
