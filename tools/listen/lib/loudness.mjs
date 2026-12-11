/* EBU R128 / ITU-R BS.1770-4 loudness for the listen harness: a thin wrapper over the
   app's own meter (src/shared/dsp/r128.js, B07), so the harness measures exactly what
   the player measures. */
import { createLoudnessMeter, energyToLufs } from '../../../src/shared/dsp/r128.js';

/** @param {{sampleRate: number, channels: Float32Array[]}} a */
function meter({ sampleRate, channels }) {
  const m = createLoudnessMeter({ sampleRate, channels: channels.length });
  m.push(channels);
  return m;
}

/**
 * Integrated loudness with absolute (-70 LUFS) and relative (-10 LU) gates.
 * @param {{sampleRate: number, channels: Float32Array[]}} audio
 * @returns {number} LUFS (-Infinity for silence)
 */
export function integratedLufs(audio) {
  return meter(audio).integrated();
}

/**
 * Short-term (3 s window) loudness, one value per 100 ms.
 * @param {{sampleRate: number, channels: Float32Array[]}} audio
 * @returns {number[]}
 */
export function shortTermLufs(audio) {
  return Array.from(meter(audio).shortTerms(), energyToLufs);
}
