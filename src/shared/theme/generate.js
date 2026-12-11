/* Textures drawn from a seed: a theme says "wood, seed 7, this tint" and stays a few bytes.
   Each pattern is a square tile that repeats without a seam (the noise wraps at the
   tile's edge), returned as RGBA pixels: the tint, shaded light and dark, with the
   pattern's own alpha times the texture's opacity. Same input, same pixels. */
import { rgb } from '../palette/palette.js';

export const TILE = 128;

/** mulberry32: small, fast and the same everywhere. @param {number} seed */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise on a wrapping lattice of `cells` x `cells`, sampled at tile pixels. @param {() => number} r @param {number} cells @param {number} n */
function lattice(r, cells, n) {
  const v = Float32Array.from({ length: cells * cells }, r);
  const out = new Float32Array(n * n), k = cells / n;
  const s = (/** @type {number} */ t) => t * t * (3 - 2 * t);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = x * k, fy = y * k, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = s(fx - x0), ty = s(fy - y0);
    const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
    const a = v[y0 * cells + x0] + (v[y0 * cells + x1] - v[y0 * cells + x0]) * tx;
    const b = v[y1 * cells + x0] + (v[y1 * cells + x1] - v[y1 * cells + x0]) * tx;
    out[y * n + x] = a + (b - a) * ty;
  }
  return out;
}

/** Light (0..1, 0.5 = the tint itself) and alpha (0..1) per pixel, for each pattern. */
const PATTERNS = {
  /** @param {() => number} r @param {number} n */
  brushed(r, n) {
    const row = Float32Array.from({ length: n }, r), L = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
      let acc = 0.5;
      for (let x = 0; x < n * 2; x++) { acc = acc * 0.9 + r() * 0.1; if (x >= n) L[y * n + x - n] = 0.3 + row[y] * 0.25 + acc * 0.45; }
    }
    return { L, A: 1 };
  },
  /** @param {() => number} r @param {number} n */
  wood(r, n) {
    const warp = lattice(r, 4, n), fine = lattice(r, 32, n), L = new Float32Array(n * n), rings = 6 + Math.floor(r() * 5);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, t = (x / n + warp[i] * 0.35) * rings;
      L[i] = 0.32 + 0.38 * Math.pow(0.5 + 0.5 * Math.sin(t * Math.PI * 2), 3) + fine[i] * 0.18 + (y % 2) * 0.02;
    }
    return { L, A: 1 };
  },
  /** @param {() => number} r @param {number} n */
  paper(r, n) {
    const soft = lattice(r, 8, n), L = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) L[i] = 0.62 + soft[i] * 0.1 + r() * 0.08;
    return { L, A: 1 };
  },
  /** @param {() => number} r @param {number} n */
  felt(r, n) {
    const a = lattice(r, 16, n), b = lattice(r, 64, n), L = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) L[i] = 0.35 + a[i] * 0.2 + b[i] * 0.2 + r() * 0.06;
    return { L, A: 1 };
  },
  /** @param {() => number} r @param {number} n */
  carbon(r, n) {
    const L = new Float32Array(n * n), c = 8;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const cx = Math.floor(x / c), cy = Math.floor(y / c), u = (x % c) / c, v = (y % c) / c;
      const along = (cx + cy) % 2 ? u : v;
      L[y * n + x] = 0.25 + 0.4 * Math.sin(along * Math.PI) + r() * 0.03;
    }
    return { L, A: 1 };
  },
  /** @param {() => number} r @param {number} n */
  grain(r, n) {
    const L = new Float32Array(n * n), A = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) { const g = r(); L[i] = g; A[i] = Math.abs(g - 0.5) * 2; }
    return { L, A };
  },
  /** @param {() => number} _r @param {number} n */
  crt(_r, n) {
    const L = new Float32Array(n * n), A = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, line = y % 3 === 2;
      L[i] = line ? 0 : 0.5 + ((x % 3) - 1) * 0.08;
      A[i] = line ? 0.85 : 0.08;
    }
    return { L, A };
  },
};

/**
 * @param {{pattern: string, seed: number, tint: string, opacity?: number}} t
 * @param {number} [n] tile size in pixels
 * @returns {{w: number, h: number, data: Uint8ClampedArray}}
 */
export function generateTexture(t, n = TILE) {
  const make = /** @type {Record<string, (r: () => number, n: number) => {L: Float32Array, A: number | Float32Array}>} */ (PATTERNS)[t.pattern];
  if (!make) throw new Error(`unknown pattern ${t.pattern}`);
  const { L, A } = make(rng(t.seed), n);
  const [tr, tg, tb] = rgb(t.tint), op = t.opacity ?? 1;
  const data = new Uint8ClampedArray(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const l = Math.max(0, Math.min(1, L[i]));
    /* below 0.5 the tint darkens toward black, above it lightens toward white */
    const f = (/** @type {number} */ c) => (l < 0.5 ? c * l * 2 : c + (255 - c) * (l - 0.5) * 2);
    data[i * 4] = f(tr); data[i * 4 + 1] = f(tg); data[i * 4 + 2] = f(tb);
    data[i * 4 + 3] = 255 * op * (typeof A === 'number' ? A : A[i]);
  }
  return { w: n, h: n, data };
}

/** A gradient texture as a CSS background value; opacity goes into the stops' alpha. @param {{angle: number, stops: Array<[string, number]>, opacity?: number}} t */
export function gradientCss(t) {
  const op = t.opacity ?? 1;
  const stops = t.stops.map(([c, at]) => {
    const [r, g, b] = rgb(solid6(c)), a = alphaOf(c) * op;
    return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000}) ${Math.round(at * 1000) / 10}%`;
  });
  return `linear-gradient(${t.angle}deg, ${stops.join(', ')})`;
}
/** @param {string} c */
const solid6 = (c) => { const h = c.slice(1); return '#' + (h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6)); };
/** @param {string} c */
const alphaOf = (c) => (c.length === 9 ? parseInt(c.slice(7), 16) / 255 : 1);
