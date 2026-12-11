/* Which words sit on which surfaces, and whether they can be read there (WCAG 2 contrast,
   4.5:1 for text). The editor warns; it never blocks, because a theme is the user's. */
import { contrast, mix } from '../palette/palette.js';

export const MIN_TEXT = 4.5;

/** [text token, background token]: the pairs the app actually paints */
export const PAIRS = [
  ['ui.fg', 'ui.bg'], ['ui.text', 'ui.surface'], ['ui.textDim', 'ui.surface'], ['ui.textBright', 'ui.chrome'],
  ['ui.text', 'ui.chrome'], ['ui.onAccent', 'ui.accent'], ['ui.overlayFg', 'ui.overlayBg'],
  ['ui.overlayDim', 'ui.overlayBg'], ['ui.warn', 'ui.overlayBg'], ['ui.menuFg', 'ui.menuBg'], ['ui.menuHead', 'ui.menuBg'],
  ['ui.textBright', 'ui.selection'], ['face.lcdOn', 'face.lcd'], ['face.brushHi', 'face.panel'], ['face.amber', 'face.panel'],
  ['face.vuInk', 'face.vuFace'], ['face.black', 'face.amber'],
];

/** #rgb, #rrggbb or #rrggbbaa as #rrggbb, laid over `under` when it has alpha. @param {string} c @param {string} [under] */
export function solid(c, under = '#000000') {
  let h = String(c).replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  if (h.length === 8) return mix(under, '#' + h.slice(0, 6), parseInt(h.slice(6), 16) / 255);
  return '#' + h.slice(0, 6);
}

/**
 * Every pair below the minimum, worst first.
 * @param {Record<string, string | number>} tokens all tokens (resolved)
 * @param {number} [min]
 * @returns {{fg: string, bg: string, ratio: number}[]}
 */
export function contrastWarnings(tokens, min = MIN_TEXT) {
  const out = [];
  for (const [fg, bg] of PAIRS) {
    const b = solid(String(tokens[bg]), solid(String(tokens['ui.bg'])));
    const ratio = Math.round(contrast(solid(String(tokens[fg]), b), b) * 100) / 100;
    if (ratio < min) out.push({ fg, bg, ratio });
  }
  return out.sort((a, b) => a.ratio - b.ratio);
}
