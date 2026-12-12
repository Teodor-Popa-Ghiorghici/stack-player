/* The spectrogram's colour ramp: quiet is the background, then the theme's main ink, then
   its hot ink. Built once per theme as a 256-entry RGBA table, so a frame only looks up. */

/** '#rgb', '#rrggbb' or '#rrggbbaa' -> [r, g, b] (black for anything else). @param {string} hex */
export function rgb(hex) {
  const h = String(hex || '').trim().replace(/^#/, '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  if (!/^[0-9a-f]{6}$/i.test(full)) return [0, 0, 0];
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

/**
 * @param {string} bg @param {string} mid @param {string} hot
 * @returns {Uint8ClampedArray} 256 x RGBA
 */
export function heatTable(bg, mid, hot) {
  const a = rgb(bg), b = rgb(mid), c = rgb(hot);
  const out = new Uint8ClampedArray(256 * 4);
  for (let v = 0; v < 256; v++) {
    /* a gamma lifts the quiet parts a little, so a soft song still draws */
    const x = Math.pow(v / 255, 0.7);
    const [p, q, k] = x < 0.6 ? [a, b, x / 0.6] : [b, c, (x - 0.6) / 0.4];
    for (let j = 0; j < 3; j++) out[v * 4 + j] = Math.round(p[j] + (q[j] - p[j]) * k);
    out[v * 4 + 3] = 255;
  }
  return out;
}
