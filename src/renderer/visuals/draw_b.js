/* The spectrogram, the particles and the bars over the art (see draw_a.js for Frame). */
import { bargraph, clear } from './draw_a.js';
import { stepParticles, particleAt, PARTICLE_COUNT } from './particles_n.js';

/** @typedef {import('./draw_a.js').Frame} Frame */

/* The spectrogram is a small picture (COLS x ROWS) written one column a frame into a ring
   and stretched over the panel: two drawImage calls a frame, whatever the panel's size. */
const COLS = 320, ROWS = 160;

export function createSpectrogram() {
  const cv = document.createElement('canvas');
  cv.width = COLS; cv.height = ROWS;
  const q = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d', { willReadFrequently: false }));
  const col = q.createImageData(1, ROWS);
  let at = 0;
  /** @type {Uint8ClampedArray | null} */
  let table = null;
  let tableKey = '';
  return {
    /** @param {Uint8ClampedArray} t @param {string} key */
    heat(t, key) { if (key !== tableKey) { table = t; tableKey = key; q.fillStyle = `rgb(${t[0]},${t[1]},${t[2]})`; q.fillRect(0, 0, COLS, ROWS); } },
    /** @param {CanvasRenderingContext2D} g @param {number} w @param {number} h @param {Frame} d @param {boolean} advance */
    draw(g, w, h, d, advance) {
      if (advance && table) {
        /* rows are log-spaced: low notes get room, as on the bars */
        const bins = d.freq.length;
        for (let y = 0; y < ROWS; y++) {
          const f = Math.floor(Math.pow((ROWS - 1 - y) / ROWS, 2.2) * bins * 0.7);
          const v = d.freq[f] || 0, o = y * 4, k = v * 4;
          col.data[o] = table[k]; col.data[o + 1] = table[k + 1]; col.data[o + 2] = table[k + 2]; col.data[o + 3] = 255;
        }
        q.putImageData(col, at, 0);
        at = (at + 1) % COLS;
      }
      /* oldest on the left: the ring from `at` to the end, then from 0 to `at` */
      g.imageSmoothingEnabled = true;
      const a = COLS - at, sx = w / COLS;
      g.drawImage(cv, at, 0, a, ROWS, 0, 0, a * sx, h);
      if (at) g.drawImage(cv, 0, 0, at, ROWS, a * sx, 0, at * sx + 1, h);
    },
  };
}

/** Particles: sparks drift out from the middle; the beat throws them, the level speeds them. */
export function particles(/** @type {CanvasRenderingContext2D} */ g, /** @type {number} */ w, /** @type {number} */ h, /** @type {Frame} */ d, /** @type {any} */ ps, /** @type {boolean} */ advance) {
  clear(g, w, h, d.ink.black);
  if (advance) stepParticles(ps, d.dt, d.level, d.beat);
  const cx = w / 2, cy = h / 2, sx = w / 2, sy = h / 2, k = Math.max(1.5, Math.min(w, h) / 260);
  const near = new Path2D(), far = new Path2D();
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const p = particleAt(ps, i), s = p.size * k * (1 + d.level);
    (p.size > 1.4 ? far : near).rect(cx + p.x * sx - s / 2, cy + p.y * sy - s / 2, s, s);
  }
  g.fillStyle = d.ink.amber; g.fill(near);
  g.fillStyle = d.ink.white; g.fill(far);
  /* a soft core that swells on the beat */
  g.globalAlpha = 0.25 + d.beat * 0.5;
  g.beginPath(); g.arc(cx, cy, Math.min(w, h) * (0.04 + d.beat * 0.06), 0, Math.PI * 2);
  g.fillStyle = d.ink.red; g.fill();
  g.globalAlpha = 1;
}

/** Bars over the art: the cover fills the panel, dimmed, and bars stand on it in the theme's inks. */
export function artBars(/** @type {CanvasRenderingContext2D} */ g, /** @type {number} */ w, /** @type {number} */ h, /** @type {Frame} */ d) {
  if (!d.art) return bargraph(g, w, h, d);
  clear(g, w, h, d.ink.black);
  const iw = /** @type {any} */ (d.art).naturalWidth || /** @type {any} */ (d.art).width || 1;
  const ih = /** @type {any} */ (d.art).naturalHeight || /** @type {any} */ (d.art).height || 1;
  const s = Math.max(w / iw, h / ih), dw = iw * s, dh = ih * s;
  g.globalAlpha = 0.5;
  g.drawImage(d.art, (w - dw) / 2, (h - dh) / 2, dw, dh);
  g.globalAlpha = 0.8;
  const n = d.bands.length, bw = w / n, p = new Path2D(), pk = new Path2D();
  for (let i = 0; i < n; i++) {
    const bh = d.bands[i] * h * 0.7;
    p.rect(i * bw + 2, h - bh, bw - 4, bh);
    pk.rect(i * bw + 2, h - d.peaks[i] * h * 0.7 - 3, bw - 4, 2);
  }
  g.fillStyle = d.ink.amber; g.fill(p);
  g.globalAlpha = 1;
  g.fillStyle = d.ink.white; g.fill(pk);
}
export { clear };
