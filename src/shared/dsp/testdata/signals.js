/* Test signal generators (EBU Tech 3341 / 3342 style). Test-only helpers. */

/**
 * Concatenated 1 kHz sine segments; levels are per-channel peak dBFS, null = silence.
 * Phase runs on across segments like a tone generator's would.
 * @param {number} sr
 * @param {[number, number | null][]} segs  [seconds, dBFS]
 * @param {number} [freq]
 */
export function tones(sr, segs, freq = 1000) {
  const total = segs.reduce((a, [s]) => a + Math.round(s * sr), 0);
  const out = new Float32Array(total);
  let n = 0;
  for (const [sec, db] of segs) {
    const len = Math.round(sec * sr);
    const a = db == null ? 0 : Math.pow(10, db / 20);
    for (let i = 0; i < len; i++, n++) out[n] = a * Math.sin((2 * Math.PI * freq * n) / sr);
  }
  return out;
}

/**
 * Sine with fade in/out (10 ms), amplitude in full-scale fraction, phase in degrees.
 * @param {number} sr @param {number} freq @param {number} amp @param {number} phaseDeg
 * @param {number} [sec]
 */
export function fadedSine(sr, freq, amp, phaseDeg, sec = 1) {
  const len = Math.round(sec * sr);
  const fade = Math.round(0.01 * sr);
  const ph = (phaseDeg * Math.PI) / 180;
  const out = new Float32Array(len);
  for (let n = 0; n < len; n++) {
    const env = Math.min(1, n / fade, (len - 1 - n) / fade);
    out[n] = env * amp * Math.sin((2 * Math.PI * freq * n) / sr + ph);
  }
  return out;
}

/** small deterministic PRNG so failures reproduce */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
