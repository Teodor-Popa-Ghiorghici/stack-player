/* The game discs (B26 easter egg, a nod to the gift's TempleOS games): five short chiptunes
   made here from a seed (square and triangle waves, never a recording), as 16-bit mono WAV. */

export const GAME_DISCS = ['Afterlife Arcade', 'Sky Temple', 'Crystal Caves', 'Neon Runner', 'Final Boss'];
const RATE = 22050;
const SCALE = [0, 2, 3, 5, 7, 8, 10, 12];

/** mulberry32 @param {number} seed */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Samples of one tune. @param {number} n disc number 0..4 @param {number} seconds */
export function tune(n, seconds = 16) {
  const r = rng(n * 7919 + 17);
  const bpm = 120 + Math.floor(r() * 60);
  const step = Math.round((RATE * 60) / bpm / 2);
  const root = 45 + Math.floor(r() * 12);
  const melody = Array.from({ length: 16 }, () => SCALE[Math.floor(r() * SCALE.length)]);
  const bass = Array.from({ length: 4 }, () => SCALE[Math.floor(r() * 4)]);
  const out = new Float32Array(Math.round(RATE * seconds));
  let pm = 0, pb = 0; // prettier-ignore
  for (let i = 0; i < out.length; i++) {
    const s = Math.floor(i / step);
    const inStep = (i % step) / step;
    const hm = 440 * Math.pow(2, (root + 12 + melody[s % 16] - 69) / 12);
    const hb = 440 * Math.pow(2, (root - 12 + bass[Math.floor(s / 8) % 4] - 69) / 12);
    pm = (pm + hm / RATE) % 1;
    pb = (pb + hb / RATE) % 1;
    const env = Math.max(0, 1 - inStep * 1.4);
    const sq = pm < 0.25 ? 1 : -1;
    const tri = 4 * Math.abs(pb - 0.5) - 1;
    const fade = Math.min(1, i / 2000, (out.length - i) / 4000);
    out[i] = fade * (0.22 * sq * env + 0.3 * tri);
  }
  return out;
}

/** @param {Float32Array} x @returns {Uint8Array} */
export function wav16(x) {
  const b = new Uint8Array(44 + x.length * 2);
  const v = new DataView(b.buffer);
  const s = (/** @type {number} */ o, /** @type {string} */ t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); // prettier-ignore
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); // prettier-ignore
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, x.length * 2, true); // prettier-ignore
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), true);
  return b;
}

/** Keys typed in a row that unlock it: G A M E S. */
export const SECRET = ['g', 'a', 'm', 'e', 's'];

/** Watches keys for a secret word; true on the key that completes it. @param {string[]} word */
export function createSecret(word) {
  let at = 0;
  /** @param {string} key */
  return (key) => {
    const k = String(key).toLowerCase();
    at = k === word[at] ? at + 1 : k === word[0] ? 1 : 0;
    if (at === word.length) return (at = 0), true;
    return false;
  };
}
