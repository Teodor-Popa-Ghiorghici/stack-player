/* B26 analysis drawings: the goniometer (points rotated 45 degrees, mono upright) and the
   rolling spectrogram (one column per frame, low frequencies at the bottom, log scale). */
import { gonioPoint } from '../../shared/analysis/gonio.js';

/** @param {HTMLCanvasElement} cv @param {Float32Array} pts interleaved L,R @param {{ink: string, dim: string}} c */
export function drawGonio(cv, pts, c) {
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  const w = cv.width, h = cv.height, half = Math.min(w, h) / 2; // prettier-ignore
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = c.dim;
  g.beginPath();
  g.moveTo(w / 2, 0), g.lineTo(w / 2, h), g.moveTo(0, h / 2), g.lineTo(w, h / 2); // prettier-ignore
  g.moveTo(w / 2 - half, h / 2 + half), g.lineTo(w / 2 + half, h / 2 - half), g.moveTo(w / 2 - half, h / 2 - half), g.lineTo(w / 2 + half, h / 2 + half); // prettier-ignore
  g.stroke();
  g.fillStyle = c.ink;
  for (let i = 0; i < pts.length; i += 2) {
    const [x, y] = gonioPoint(pts[i], pts[i + 1]);
    g.fillRect(w / 2 + x * half * 0.95, h / 2 - y * half * 0.95, 1.5, 1.5);
  }
}

/**
 * Shifts the spectrogram one column left and draws the new one.
 * @param {HTMLCanvasElement} cv @param {Float32Array} db analyser bins (dB) @param {number} sampleRate
 */
export function drawSpectroColumn(cv, db, sampleRate) {
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  const w = cv.width, h = cv.height; // prettier-ignore
  g.drawImage(cv, -1, 0);
  const nyq = sampleRate / 2;
  const lo = Math.log10(30), hi = Math.log10(nyq); // prettier-ignore
  for (let y = 0; y < h; y++) {
    const hz = Math.pow(10, lo + ((h - 1 - y) / (h - 1)) * (hi - lo));
    const v = db[Math.min(db.length - 1, Math.round((hz / nyq) * db.length))];
    const t = Math.max(0, Math.min(1, (v + 120) / 100));
    g.fillStyle = heat(t);
    g.fillRect(w - 1, y, 1, 1);
  }
}

/** Black, blue, magenta, orange, white. @param {number} t 0..1 */
function heat(t) {
  const r = Math.round(255 * Math.min(1, Math.max(0, t * 2 - 0.4)));
  const gg = Math.round(255 * Math.min(1, Math.max(0, t * 2 - 1)));
  const b = Math.round(255 * Math.min(1, t * 2.5) * (t < 0.7 ? 1 : 1 - (t - 0.7) * 2));
  return `rgb(${r},${gg},${Math.max(0, b)})`;
}

/** The frequency drawn at canvas row y (for the cutoff line). @param {number} hz @param {number} h @param {number} sampleRate */
export const rowOf = (hz, h, sampleRate) => {
  const lo = Math.log10(30), hi = Math.log10(sampleRate / 2); // prettier-ignore
  return h - 1 - ((Math.log10(Math.max(30, hz)) - lo) / (hi - lo)) * (h - 1);
};
