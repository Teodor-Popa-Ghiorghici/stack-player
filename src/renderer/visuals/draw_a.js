/* The bar visuals and the scope. Each draws a whole frame into `g` (w x h CSS px) from the
   frame data `d` (visual.js). Bars of one colour are drawn as one path: a frame is a
   handful of fills, cheap on a software renderer. */

/**
 * @typedef {object} Frame
 * @property {Float32Array} bands  0..1 @property {Float32Array} peaks 0..1
 * @property {Uint8Array} wave  time domain, 128 = silence @property {Uint8Array} freq
 * @property {Record<string, string>} ink  the theme's face inks (black, amber, red, white, cyan, grid)
 * @property {CanvasImageSource | null} art @property {number} dt seconds since the last frame
 * @property {number} level 0..1 overall energy @property {number} beat 0..1 low bands
 */

/** @param {CanvasRenderingContext2D} g @param {number} w @param {number} h @param {string} c */
export const clear = (g, w, h, c) => { g.fillStyle = c; g.fillRect(0, 0, w, h); };

/** Bars split into a cool, a warm and a hot path, so a frame is three fills. */
function bars(/** @type {CanvasRenderingContext2D} */ g, /** @type {Frame} */ d, /** @type {(i: number, v: number, lane: Path2D[]) => void} */ each) {
  const lanes = [new Path2D(), new Path2D(), new Path2D()];
  for (let i = 0; i < d.bands.length; i++) each(i, d.bands[i], lanes);
  g.fillStyle = d.ink.amber; g.fill(lanes[0]);
  g.fillStyle = d.ink.amberHot || d.ink.amber; g.fill(lanes[1]);
  g.fillStyle = d.ink.red; g.fill(lanes[2]);
}
const lane = (/** @type {number} */ v) => (v > 0.78 ? 2 : v > 0.5 ? 1 : 0);

/** Mirrored: bars up and down from the middle line, peaks held above and below. */
export function mirrored(/** @type {CanvasRenderingContext2D} */ g, /** @type {number} */ w, /** @type {number} */ h, /** @type {Frame} */ d) {
  clear(g, w, h, d.ink.black);
  const n = d.bands.length, bw = w / n, mid = h / 2;
  bars(g, d, (i, v, L) => {
    const x = i * bw + 1, hh = v * (mid - 4);
    L[lane(v)].rect(x, mid - hh, bw - 2, hh * 2 || 1);
  });
  const p = new Path2D();
  for (let i = 0; i < n; i++) {
    const hh = d.peaks[i] * (mid - 4);
    p.rect(i * bw + 1, mid - hh - 3, bw - 2, 2);
    p.rect(i * bw + 1, mid + hh + 1, bw - 2, 2);
  }
  g.fillStyle = d.ink.white; g.fill(p);
  g.fillStyle = d.ink.grid; g.fillRect(0, mid, w, 1);
}

/** Bargraph: LED blocks standing on the floor, like a hi-fi's display. */
export function bargraph(/** @type {CanvasRenderingContext2D} */ g, /** @type {number} */ w, /** @type {number} */ h, /** @type {Frame} */ d) {
  clear(g, w, h, d.ink.black);
  const n = d.bands.length, bw = w / n, step = Math.max(4, Math.round(h / 40));
  const off = new Path2D();
  bars(g, d, (i, v, L) => {
    const x = i * bw + 1, top = h - v * (h - 6);
    for (let y = h - step; y > 2; y -= step) {
      if (y >= top) L[lane((h - y) / h)].rect(x, y, bw - 2, step - 1);
      else off.rect(x, y, bw - 2, step - 1);
    }
  });
  g.fillStyle = d.ink.grid; g.fill(off);
  const p = new Path2D();
  for (let i = 0; i < n; i++) p.rect(i * bw + 1, h - d.peaks[i] * (h - 6) - 2, bw - 2, 2);
  g.fillStyle = d.ink.white; g.fill(p);
}

/** Scope: the waveform as one line over a faint axis. */
export function scope(/** @type {CanvasRenderingContext2D} */ g, /** @type {number} */ w, /** @type {number} */ h, /** @type {Frame} */ d) {
  clear(g, w, h, d.ink.black);
  g.fillStyle = d.ink.grid; g.fillRect(0, h / 2, w, 1);
  const n = d.wave.length;
  if (!n) return;
  g.beginPath();
  const stepX = Math.max(1, Math.floor(w / 512));
  for (let x = 0; x <= w; x += stepX) {
    const v = (d.wave[Math.min(n - 1, Math.floor((x / w) * n))] - 128) / 128;
    const y = h / 2 + v * (h / 2 - 4);
    if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.strokeStyle = d.ink.cyan; g.lineWidth = 2; g.stroke();
}

/** Circular: bars round a ring, the art in the middle (a turning label when there is one). */
export function circular(/** @type {CanvasRenderingContext2D} */ g, /** @type {number} */ w, /** @type {number} */ h, /** @type {Frame} */ d) {
  clear(g, w, h, d.ink.black);
  const cx = w / 2, cy = h / 2, r0 = Math.min(w, h) * 0.24, len = Math.min(w, h) * 0.22;
  const n = d.bands.length;
  if (d.art) {
    g.save();
    g.beginPath(); g.arc(cx, cy, r0 - 4, 0, Math.PI * 2); g.clip();
    g.globalAlpha = 0.85 + d.beat * 0.15;
    g.drawImage(d.art, cx - r0, cy - r0, r0 * 2, r0 * 2);
    g.restore();
  }
  /* each band appears twice, mirrored left and right, so the ring is symmetrical */
  bars(g, d, (i, v, L) => {
    for (const side of [-1, 1]) {
      const a = -Math.PI / 2 + side * ((i + 0.5) / n) * Math.PI;
      const c = Math.cos(a), s = Math.sin(a), r1 = r0 + 2 + v * len;
      /* a bar is a short thick segment: draw it as a small rotated quad */
      const t = Math.max(1.5, (Math.PI * r0) / n / 2.4), nx = -s * t, ny = c * t;
      const p = L[lane(v)];
      p.moveTo(cx + c * r0 + nx, cy + s * r0 + ny); p.lineTo(cx + c * r1 + nx, cy + s * r1 + ny);
      p.lineTo(cx + c * r1 - nx, cy + s * r1 - ny); p.lineTo(cx + c * r0 - nx, cy + s * r0 - ny); p.closePath();
    }
  });
  g.beginPath(); g.arc(cx, cy, r0, 0, Math.PI * 2);
  g.strokeStyle = d.ink.grid; g.lineWidth = 2; g.stroke();
}
