/* Particles: points drift out from the middle, pushed by the music's energy, and come
   back when they leave the picture. Seeded, so a test (and a screenshot) is repeatable;
   one flat Float32Array, so a frame allocates nothing. */

const F = 5; /* x, y, vx, vy, life */

/** @param {number} seed */
export function rng(seed) {
  let h = (seed >>> 0) || 1;
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return (h >>> 0) / 4294967296;
  };
}

/** @param {number} n @param {number} [seed] */
export function createParticles(n, seed = 7) {
  const p = new Float32Array(n * F);
  const r = rng(seed);
  for (let i = 0; i < n; i++) respawn(p, i, r, r());
  return { p, n, r };
}

/** @param {Float32Array} p @param {number} i @param {() => number} r @param {number} [life] */
function respawn(p, i, r, life = 0) {
  const a = r() * Math.PI * 2, s = 0.02 + r() * 0.08;
  const o = i * F;
  p[o] = Math.cos(a) * 0.02; p[o + 1] = Math.sin(a) * 0.02;
  p[o + 2] = Math.cos(a) * s; p[o + 3] = Math.sin(a) * s;
  p[o + 4] = life;
}

/**
 * Moves every particle `dt` seconds. Positions are -1..1 around the middle; `energy` 0..1
 * speeds them up, `beat` 0..1 (the low bands) kicks them outward.
 * @param {ReturnType<typeof createParticles>} ps @param {number} dt @param {number} energy @param {number} beat
 */
export function stepParticles(ps, dt, energy, beat) {
  const { p, n, r } = ps;
  const push = 0.25 + energy * 2.5 + beat * 3;
  const d = Math.min(0.1, Math.max(0, dt));
  for (let i = 0; i < n; i++) {
    const o = i * F;
    p[o] += p[o + 2] * push * d;
    p[o + 1] += p[o + 3] * push * d;
    p[o + 4] += d;
    if (Math.abs(p[o]) > 1.05 || Math.abs(p[o + 1]) > 1.05 || p[o + 4] > 8) respawn(p, i, r);
  }
  return ps;
}

/** The i-th particle's x, y (-1..1) and size factor (grows as it travels). @param {ReturnType<typeof createParticles>} ps @param {number} i */
export function particleAt(ps, i) {
  const o = i * F, x = ps.p[o], y = ps.p[o + 1];
  return { x, y, size: 0.5 + Math.min(1, Math.hypot(x, y)) * 1.5 };
}
export const PARTICLE_FIELDS = F;
