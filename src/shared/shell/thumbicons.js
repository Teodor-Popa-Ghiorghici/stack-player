/* The glyphs on the Windows taskbar thumbnail's buttons (B24): previous, play, pause, next,
   drawn as RGBA pixels so the repository carries no extra image files and the colour follows
   the app's amber. Pure: electron/thumbar.js hands the bytes to nativeImage. */

export const INK = Object.freeze([232, 168, 64]);

/** Shapes in a 16 x 16 box: triangles as three points, bars as x, y, w, h. */
const SHAPES = {
  play: { tri: [[[4, 2.5], [4, 13.5], [13, 8]]], bars: [] },
  pause: { tri: [], bars: [[3.5, 2.5, 3, 11], [9.5, 2.5, 3, 11]] },
  next: { tri: [[[2.5, 2.5], [2.5, 13.5], [11, 8]]], bars: [[11.5, 2.5, 2.5, 11]] },
  prev: { tri: [[[13.5, 2.5], [13.5, 13.5], [5, 8]]], bars: [[2, 2.5, 2.5, 11]] },
};

/** @param {number[][]} t @param {number} x @param {number} y */
function inTriangle(t, x, y) {
  const s = (/** @type {number[]} */ a, /** @type {number[]} */ b) => (x - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (y - b[1]);
  const d1 = s(t[0], t[1]);
  const d2 = s(t[1], t[2]);
  const d3 = s(t[2], t[0]);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/**
 * @param {'play' | 'pause' | 'next' | 'prev'} name
 * @param {number} [size]  pixels per side; the glyph is drawn on a 16 unit grid and scaled
 * @returns {{width: number, height: number, rgba: Uint8Array}}
 */
export function thumbIcon(name, size = 32) {
  const shape = SHAPES[name];
  const rgba = new Uint8Array(size * size * 4);
  const k = 16 / size;
  const N = 4;
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      let hit = 0;
      for (let i = 0; i < N; i++)
        for (let j = 0; j < N; j++) {
          const x = (px + (i + 0.5) / N) * k;
          const y = (py + (j + 0.5) / N) * k;
          if (shape.tri.some((t) => inTriangle(t, x, y)) || shape.bars.some(([bx, by, w, h]) => x >= bx && x <= bx + w && y >= by && y <= by + h)) hit++;
        }
      const o = (py * size + px) * 4;
      rgba.set([INK[0], INK[1], INK[2], Math.round((hit / (N * N)) * 255)], o);
    }
  return { width: size, height: size, rgba };
}
