/* The disc under the art, drawn on a canvas: today's CD (the art printed on it, turning
   in the rack's 24 steps), vinyl with a tonearm that walks inward with the song, a
   cassette whose reels fill and empty, or just the art. Geometry is pure
   (src/shared/nowplaying/disc.js); inks are the theme's face inks. */
import { spinAngle, tonearm, reels } from '../../shared/nowplaying/index.js';

const INK = { black: '#0a0a0c', case_: '#1c1d21', panel: '#33353c', brush: '#6e727d', platter: '#c8ccd4', groove: '#9aa0ad',
  grooveDark: '#7b808c', hub: '#d7dbe2', hubRing: '#8b909b', white: '#e8ecf2', amber: '#ffb43c' };

/**
 * @param {CanvasRenderingContext2D} g @param {number} size  the square's side, CSS px
 * @param {{disc: import('../../shared/nowplaying/disc.js').Disc, art: CanvasImageSource | null, clock: number,
 *   progress: number, engaged: boolean, inks: Record<string, string>}} s
 */
export function drawDisc(g, size, s) {
  const P = { ...INK, ...s.inks };
  g.clearRect(0, 0, size, size);
  if (s.disc === 'none') return artSquare(g, size, s.art, P);
  if (s.disc === 'cassette') return cassette(g, size, s, P);
  const vinyl = s.disc === 'vinyl';
  /* vinyl leaves room top right for the tonearm's pivot */
  const r = vinyl ? size * 0.42 : size * 0.48, cx = vinyl ? size * 0.45 : size / 2, cy = vinyl ? size * 0.53 : size / 2;
  g.save();
  g.translate(cx, cy);
  g.rotate(spinAngle(s.disc, s.clock));
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
  g.fillStyle = vinyl ? P.black : P.platter; g.fill();
  /* grooves (vinyl) or the data side's rings (CD) */
  g.lineWidth = 1;
  for (let k = r - 3; k > r * (vinyl ? 0.4 : 0.2); k -= vinyl ? 2.5 : 3) {
    g.beginPath(); g.arc(0, 0, k, 0, Math.PI * 2);
    g.strokeStyle = vinyl ? (k % 5 < 2.5 ? P.case_ : P.panel) : (k % 6 < 3 ? P.groove : P.grooveDark);
    g.stroke();
  }
  const label = vinyl ? r * 0.36 : r * 0.96;
  if (s.art) {
    g.save();
    g.beginPath(); g.arc(0, 0, label, 0, Math.PI * 2);
    if (!vinyl) g.arc(0, 0, r * 0.18, 0, Math.PI * 2, true);
    g.clip();
    g.drawImage(s.art, -label, -label, label * 2, label * 2);
    g.restore();
  }
  if (!vinyl) {
    /* the sheen a CD throws, swept by the turn */
    g.globalAlpha = 0.18;
    g.beginPath(); g.arc(0, 0, r * 0.6, 0.3, 1.1); g.strokeStyle = P.white; g.lineWidth = r * 0.8; g.stroke();
    g.globalAlpha = 1;
    g.beginPath(); g.arc(0, 0, r * 0.18, 0, Math.PI * 2); g.fillStyle = P.hub; g.fill();
    g.beginPath(); g.arc(0, 0, r * 0.18, 0, Math.PI * 2); g.strokeStyle = P.hubRing; g.lineWidth = 2; g.stroke();
  }
  g.beginPath(); g.arc(0, 0, vinyl ? r * 0.03 : r * 0.07, 0, Math.PI * 2);
  g.fillStyle = vinyl ? P.hub : P.black; g.fill();
  g.restore();
  if (vinyl) arm(g, size, cx, cy, r, tonearm(s.progress, s.engaged), P);
}

/** The tonearm: a pivot top right, the arm, the headshell; `deg` from its rest. */
function arm(/** @type {CanvasRenderingContext2D} */ g, /** @type {number} */ size, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r, /** @type {number} */ deg, /** @type {any} */ P) {
  const px = size * 0.9, py = size * 0.12, len = Math.hypot(px - cx, py - cy) * 0.98;
  /* at rest the arm hangs straight down beside the record; it swings in toward the middle */
  const a = Math.PI / 2 + (deg * Math.PI) / 180;
  const ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(px, py); g.lineTo(ex, ey);
  g.strokeStyle = P.brush; g.lineWidth = Math.max(3, size * 0.018); g.stroke();
  g.save(); g.translate(ex, ey); g.rotate(a);
  g.fillStyle = P.hub; g.fillRect(-size * 0.02, -size * 0.025, size * 0.06, size * 0.05);
  g.restore();
  g.beginPath(); g.arc(px, py, size * 0.04, 0, Math.PI * 2); g.fillStyle = P.panel; g.fill();
  g.beginPath(); g.arc(px, py, size * 0.018, 0, Math.PI * 2); g.fillStyle = P.hub; g.fill();
  g.lineCap = 'butt';
  void r;
}

/** A cassette: the shell, the art as its label, two reels turning in the window. */
function cassette(/** @type {CanvasRenderingContext2D} */ g, /** @type {number} */ size, /** @type {any} */ s, /** @type {any} */ P) {
  const w = size * 0.96, h = w * 0.64, x = (size - w) / 2, y = (size - h) / 2;
  g.fillStyle = P.case_; round(g, x, y, w, h, w * 0.04); g.fill();
  /* the label: the art across the top, cover-fit */
  const lx = x + w * 0.06, ly = y + h * 0.08, lw = w * 0.88, lh = h * 0.56;
  g.fillStyle = P.platter; round(g, lx, ly, lw, lh, w * 0.02); g.fill();
  if (s.art) {
    g.save(); round(g, lx + 3, ly + 3, lw - 6, lh * 0.42, 4); g.clip();
    const iw = s.art.naturalWidth || s.art.width || 1, ih = s.art.naturalHeight || s.art.height || 1;
    const k = Math.max((lw - 6) / iw, (lh * 0.42) / ih);
    g.drawImage(s.art, lx + lw / 2 - (iw * k) / 2, ly + 3 + (lh * 0.42) / 2 - (ih * k) / 2, iw * k, ih * k);
    g.restore();
  }
  /* the window and the reels */
  const wx = lx + lw * 0.2, wy = ly + lh * 0.5, ww = lw * 0.6, wh = lh * 0.42;
  g.fillStyle = P.black; round(g, wx, wy, ww, wh, wh / 2); g.fill();
  const hub = wh * 0.18, full = wh * 0.62, rr = reels(s.progress, hub, full);
  const cyR = wy + wh / 2, lxR = wx + wh / 2, rxR = wx + ww - wh / 2;
  const turn = spinAngle('cassette', s.clock);
  for (const [cx, rad] of [[lxR, rr.left], [rxR, rr.right]]) {
    g.beginPath(); g.arc(cx, cyR, Math.min(rad, wh * 0.48), 0, Math.PI * 2); g.fillStyle = P.panel; g.fill();
    g.save(); g.translate(cx, cyR); g.rotate(turn);
    g.fillStyle = P.hub;
    for (let k = 0; k < 6; k++) { g.rotate(Math.PI / 3); g.fillRect(-1.5, hub * 0.4, 3, hub * 0.6); }
    g.beginPath(); g.arc(0, 0, hub * 0.4, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  /* screws and the head notches along the bottom edge */
  g.fillStyle = P.brush;
  for (const [sx, sy] of [[x + w * 0.04, y + h * 0.06], [x + w * 0.96, y + h * 0.06], [x + w * 0.04, y + h * 0.94], [x + w * 0.96, y + h * 0.94]]) {
    g.beginPath(); g.arc(sx, sy, size * 0.01, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = P.panel; g.fillRect(x + w * 0.3, y + h * 0.84, w * 0.4, h * 0.12);
}

function artSquare(/** @type {CanvasRenderingContext2D} */ g, /** @type {number} */ size, /** @type {CanvasImageSource | null} */ art, /** @type {any} */ P) {
  const m = size * 0.04;
  g.fillStyle = P.case_; g.fillRect(m, m, size - 2 * m, size - 2 * m);
  if (art) g.drawImage(art, m, m, size - 2 * m, size - 2 * m);
}

/** @param {CanvasRenderingContext2D} g @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r */
function round(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
