/* Labels on discs (the gift's apps/hifi/art.js, without the vault): a disc's picture is
   painted three ways, CROP, FIT and STRETCH. A disc with no picture of its own gets
   makeArt(): album art nobody drew, deterministic per title, in the disc's own tint. */
import { mix } from '../../shared/palette/palette.js';
import { HFP } from '../../shared/palette/inks.js';

export const MODES = ['fill', 'fit', 'stretch'];
export const MODE_NAME = { fill: 'CROP', fit: 'FIT', stretch: 'STRETCH' };
export const nextMode = m => MODES[(MODES.indexOf(m) + 1) % MODES.length];

/* paint a label on a disc centred at the origin of `g` (the caller has translated and rotated), leaving the hub clear */
export function drawLabel(g, t, rad, hole, mode) {
  const src = t.label || t.art;
  if (!src) return false;
  g.save();
  g.beginPath(); g.arc(0, 0, rad - 1, 0, Math.PI * 2); g.arc(0, 0, hole, 0, Math.PI * 2, true); g.clip('evenodd');
  const w = src.width, h = src.height, d = rad * 2;
  if (mode === 'stretch') g.drawImage(src, -rad, -rad, d, d);
  else if (mode === 'fit') {
    g.fillStyle = t.pal ? mix(t.pal.avg, '#000000', 0.55) : '#101014'; g.fillRect(-rad, -rad, d, d);
    const k = d / Math.hypot(w, h);
    g.drawImage(src, -w * k / 2, -h * k / 2, w * k, h * k);
  } else { const s = Math.min(w, h); g.drawImage(src, (w - s) / 2, (h - s) / 2, s, s, -rad, -rad, d, d); }
  g.restore();
  return true;
}

/* a blob: URL for the little picture of a disc, for the parts of the Stack made of elements. It is made once per picture (the discs of an album share one) and kept: until it
   is ready the answer is '' and `cb` is called with it. */
const THUMBS = new WeakMap();
export function thumbUrl(t, cb) {
  const c = t.art; if (!c || !c.toBlob) return '';
  let e = THUMBS.get(c);
  if (!e) THUMBS.set(c, e = { url: '', busy: false, cbs: [] });
  if (e.url) return e.url;
  if (cb) e.cbs.push(cb);
  if (!e.busy) {
    e.busy = true;
    try { c.toBlob(b => { e.busy = false; if (b) { e.url = URL.createObjectURL(b); e.cbs.splice(0).forEach(f => f(e.url)); } }); } catch (err) { e.busy = false; }
  }
  return '';
}
/* album art nobody drew: a deterministic abstraction per title, in the
   disc's own tint, so every record looks like itself every time */
/** @param {string} seedStr @param {string} tint */
export function makeArt(seedStr, tint) {
  const c = document.createElement('canvas'); c.width = 96; c.height = 96;
  const q = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1000) / 1000; };
  const inks = { green: [HFP.green, HFP.lcdOn], cyan: [HFP.cyan, HFP.white], amber: [HFP.amber, HFP.red],
                 white: [HFP.white, HFP.brushHi], red: [HFP.red, HFP.amber] }[tint] || [HFP.amber, HFP.white];
  q.fillStyle = HFP.black; q.fillRect(0, 0, 96, 96);
  q.fillStyle = inks[0]; q.globalAlpha = 0.28; q.fillRect(0, 0, 96, 96); q.globalAlpha = 1;
  for (let i = 0; i < 14; i++) {
    q.fillStyle = i % 2 ? inks[1] : inks[0];
    const m = Math.floor(rnd() * 4);
    if (m === 0) q.fillRect(Math.floor(rnd() * 80), Math.floor(rnd() * 80), 8 + Math.floor(rnd() * 32), 6 + Math.floor(rnd() * 20));
    else if (m === 1) { q.beginPath(); q.arc(48, 48, 10 + i * 5, rnd() * 6, rnd() * 6 + 1.6); q.lineWidth = 3 + Math.floor(rnd() * 6); q.strokeStyle = q.fillStyle; q.stroke(); }
    else if (m === 2) for (let k = 0; k < 14; k++) q.fillRect(Math.floor(rnd() * 92), Math.floor(rnd() * 92), 4, 4);
    else q.fillRect(0, Math.floor(rnd() * 88), 96, 5);
  }
  return c;
}
