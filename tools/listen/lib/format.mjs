/* What a decoded signal actually carries: rate and channels from the header, and the
   effective bit depth (the coarsest integer grid every sample sits on). */

/**
 * @param {Float32Array[]} channels
 * @returns {number | 'float'}  8, 16, 24, or 'float' when samples sit on no integer grid
 */
export function effectiveBitDepth(channels) {
  for (const bits of [8, 16, 24]) {
    const s = 2 ** (bits - 1);
    let ok = true;
    for (const ch of channels) {
      for (let i = 0; i < ch.length && ok; i++) {
        const v = ch[i] * s;
        if (Math.abs(v - Math.round(v)) > 1e-6) ok = false;
      }
      if (!ok) break;
    }
    if (ok) return bits;
  }
  return 'float';
}

/**
 * @param {{sampleRate: number, channels: Float32Array[]}} a
 */
export function formatInfo(a) {
  const frames = a.channels[0]?.length ?? 0;
  return {
    sampleRate: a.sampleRate,
    channels: a.channels.length,
    frames,
    seconds: frames / a.sampleRate,
    bitDepth: effectiveBitDepth(a.channels),
  };
}
