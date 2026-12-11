/* The face's drawing primitives (the gift's apps/hifi/index.js, "drawing the face"):
   everything is fillRect where it can be. The face is drawn in a 480 x 386 room of its
   own; F.K is how many screen pixels one of the room's pixels is. */
import { mix, lum, contrast } from '../../shared/palette/palette.js';

/**
 * @typedef {object} Face
 * @property {CanvasRenderingContext2D} g
 * @property {number} K
 * @property {Record<string, string>} P      the inks the face is painted in
 * @property {Record<string, string>} LIFT
 * @property {string} [ACTIVE]               a switched-on button's face
 * @property {string} [ACTIVE_TEXT]          and its words
 * @property {any[]} hits                    what is under the pointer, rebuilt each frame
 * @property {Record<string, any>} S         the face's state
 * @property {(key: string, params?: Record<string, any>) => string} t   words (B14)
 * @property {any[]} labels                  the words drawn this frame, by key (B14)
 * @property {number} FS                     text scale (theme token face.textScale)
 * @property {string} font                   the face's font list (theme token font.face)
 * @property {(surface: string, x: number, y: number, w: number, h: number) => void} [texture]  lays a theme texture (B18)
 * @property {Set<string>} [away]            B19: face buttons moved off the face; their slots stay empty
 */

/* A label is drawn from its key: {k: 'face:btn.stop'} or {k, p: params}. The face records
   where each one landed, so a right-click can rename it and a test can measure it. */
/** @typedef {string | {k: string, p?: Record<string, any>}} Label */

/** @param {Face} F */
export function createPrims(F) {
  const { g, P, S } = F;
  const hits = F.hits;
  const dv = v => Math.round(v * F.K) / F.K;
  const R = (x, y, w, h, c) => {
    g.fillStyle = c;
    const x0 = dv(x | 0), y0 = dv(y | 0);
    g.fillRect(x0, y0, Math.max(1 / F.K, dv((x | 0) + (w | 0)) - x0), Math.max(1 / F.K, dv((y | 0) + (h | 0)) - y0));
  };
  /* the dimmest inks are for panels, not for reading: when they are words they are lifted,
     toward white on dark metal and toward black on a light theme's (B18). An ink that is
     also the black, the white or the bright brush of the theme is already a word's ink. */
  const lift = () => {
    const to = lum(P.panel) > 0.4 ? '#000000' : '#ffffff';
    const L = { [P.screw]: P.screwText, [P.lcdDim]: mix(P.lcdDim, to, 0.42), [P.lcdOff]: mix(P.lcdOff, to, 0.5), [P.brush]: mix(P.brush, to, 0.3), [P.amberDim]: mix(P.amberDim, to, 0.4) };
    for (const k of [P.black, P.white, P.brushHi]) delete L[k];
    F.LIFT = L;
    /* a switched-on button is lit metal, lighter than its panel in every theme */
    F.ACTIVE = mix(P.brush, '#ffffff', 0.3);
    F.ACTIVE_TEXT = [P.black, P.white, P.brushHi].reduce((a, b) => (contrast(b, F.ACTIVE) > contrast(a, F.ACTIVE) + 0.5 ? b : a));
  };
  lift();
  /* the face's font and text scale are theme tokens (font.face, face.textScale, B18): VT323
     draws Latin; the rest (Cyrillic, Greek, Arabic, Hebrew, CJK ...) falls back to the
     system's wide-coverage faces, glyph by glyph */
  /** @param {Label} l */
  const lab = l => l && typeof l === 'object' ? F.t(l.k, params(l.p)) : String(l == null ? '' : l);
  /* a param may itself be a label ({k}), e.g. the room's name inside "ROOM: {room}" */
  const params = p => { if (!p) return p; const o = {}; for (const k in p) o[k] = p[k] && typeof p[k] === 'object' ? lab(p[k]) : p[k]; return o; };
  /* a word longer than its place (a translation, a rename) is condensed into it, never cut;
     box is the place's rectangle and width; labels drawn this frame are kept in F.labels */
  const TXT = (t, x, y, c, size, align, box) => {
    const s = lab(t);
    g.fillStyle = F.LIFT[c] || c; g.font = Math.round((size || 8) * F.FS) + 'px ' + F.font;
    g.textAlign = align || 'left'; g.textBaseline = 'alphabetic';
    const max = box ? box.max : 0, w = g.measureText(s).width;
    if (max && w > max) g.fillText(s, x | 0, y | 0, max); else g.fillText(s, x | 0, y | 0);
    g.textAlign = 'left';
    if (t && typeof t === 'object') {
      const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
      F.labels.push({ key: t.k, text: s, w, max: max || 0, squeeze: max && w > max ? max / w : 1,
        x: box ? box.x : x0, y: box ? box.y : y - size * F.FS, bw: box ? box.w : Math.min(w, max || w), bh: box ? box.h : size * F.FS + 2 });
    }
  };
  const MEAS = (t, size) => { g.font = Math.round((size || 8) * F.FS) + 'px ' + F.font; return g.measureText(lab(t)).width; };
  /* a name too long for its place ends in an ellipsis; the disc under the pointer and the one playing scroll instead, and the status line says the whole of it */
  const FITC = new Map();
  const fitText = (txt, maxW, size) => {
    txt = lab(txt);
    const key = (size || 7) + '|' + maxW + '|' + txt;
    if (FITC.has(key)) return FITC.get(key);
    let out = txt;
    if (MEAS(txt, size) > maxW) { let lo = 0, hi = txt.length; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (MEAS(txt.slice(0, m) + '\u2026', size) <= maxW) lo = m; else hi = m - 1; } out = txt.slice(0, lo) + '\u2026'; }
    if (FITC.size > 900) FITC.clear();
    FITC.set(key, out);
    return out;
  };
  const scrollOff = (tw, avail) => { const span = tw - avail + 16, cyc = S.marquee % (span * 2 + 60); return cyc < 30 ? 0 : cyc < span + 30 ? cyc - 30 : cyc < span + 60 ? span : span * 2 + 60 - cyc; };
  function bevel(x, y, w, h, face, lit, dark) {
    R(x, y, w, h, face);
    R(x, y, w, 1, lit); R(x, y, 1, h, lit);
    R(x, y + h - 1, w, 1, dark); R(x + w - 1, y, 1, h, dark);
  }
  function brushed(x, y, w, h) {
    bevel(x, y, w, h, P.panel, P.panelHi, P.black);
    for (let i = 2; i < h - 2; i += 3) R(x + 2, y + i, w - 4, 1, i % 6 ? P.case_ : P.panelHi);
  }
  function screw(x, y) {
    R(x - 2, y - 2, 5, 5, P.screw);
    R(x - 1, y - 1, 3, 3, P.brush);
    R(x - 1, y, 3, 1, P.black);
  }
  function unit(x, y, w, h, title) {
    bevel(x, y, w, h, P.case_, P.panelHi, P.black);
    brushed(x + 3, y + 3, w - 6, h - 6);
    F.texture?.('metal', x + 3, y + 3, w - 6, h - 6);
    screw(x + 8, y + 9); screw(x + w - 8, y + 9);
    screw(x + 8, y + h - 9); screw(x + w - 8, y + h - 9);
    if (title) TXT(title, x + 16, y + 12, P.brushHi, 7, 'left', { x: x + 16, y: y + 4, w: w - 32, h: 10, max: w - 32 });
  }
  function led(x, y, on, col) {
    R(x - 2, y - 2, 5, 5, P.black);
    R(x - 1, y - 1, 3, 3, on ? col : P.screw);
    if (on) { g.globalAlpha = 0.35; R(x - 2, y - 2, 5, 5, col); g.globalAlpha = 1; }
  }
  function button(id, x, y, w, h, label, active, col) {
    /* B19: a button moved off the face (to a toolbar or the tray) leaves its slot empty */
    if (F.away && F.away.has(id)) return;
    bevel(x, y, w, h, active ? F.ACTIVE : P.case_, active ? P.brushHi : P.panel, P.black);
    TXT(label, x + w / 2, y + h / 2 + 3, active ? F.ACTIVE_TEXT : P.brushHi, 7, 'center', { x, y, w, h, max: w - 3 });
    hits.push({ k: 'btn', id: id, x: x, y: y, w: w, h: h });
  }
  /* a pot with a tick ring, a detent at the middle and a dot that glows */
  function knob(id, cx, cy, r, frac, label, val, tint) {
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, a = a0 + (a1 - a0) * frac;
    for (let i = 0; i <= 10; i++) {
      const ta = a0 + (a1 - a0) * (i / 10), tr = r + 3;
      const on = (i / 10) <= frac + 0.001;
      R(cx + Math.cos(ta) * tr - 1, cy + Math.sin(ta) * tr - 1, 2, 2, on ? (tint || P.amber) : P.screw);
    }
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = P.black; g.fill();
    g.beginPath(); g.arc(cx, cy, r - 1, 0, Math.PI * 2); g.fillStyle = P.brush; g.fill();
    g.beginPath(); g.arc(cx, cy, r - 3, 0, Math.PI * 2); g.fillStyle = P.panel; g.fill();
    for (let i = -r + 4; i < r - 3; i += 3) R(cx - r + 4, cy + i, (r - 4) * 2, 1, P.case_);
    const dx = Math.cos(a), dy = Math.sin(a);
    R(cx + dx * (r - 6) - 1, cy + dy * (r - 6) - 1, 3, 3, tint || P.amber);
    R(cx + dx * (r - 3) - 1, cy + dy * (r - 3) - 1, 2, 2, P.white);
    TXT(label, cx, cy + r + 11, P.brushHi, 7, 'center', { x: cx - 18, y: cy + r + 3, w: 36, h: 10, max: 36 });
    if (val != null) TXT(val, cx, cy + r + 19, tint || P.amber, 7, 'center');
    hits.push({ k: 'knob', id: id, x: cx - r - 4, y: cy - r - 4, w: (r + 4) * 2, h: (r + 4) * 2, cx: cx, cy: cy });
  }

  /* seven segments, because a proper transport does not use a webfont */
  const SEG = { '0':0x3f,'1':0x06,'2':0x5b,'3':0x4f,'4':0x66,'5':0x6d,'6':0x7d,'7':0x07,
                '8':0x7f,'9':0x6f,'-':0x40,' ':0x00,':':0x00 };
  function digit(ch, x, y, w, h, on, off) {
    const m = SEG[ch] == null ? 0 : SEG[ch], t = 2;
    const seg = [[x + t, y, w - 2 * t, t], [x + w - t, y + t, t, (h - 3 * t) / 2 + t / 2],
                 [x + w - t, y + h / 2 + t / 2, t, (h - 3 * t) / 2], [x + t, y + h - t, w - 2 * t, t],
                 [x, y + h / 2 + t / 2, t, (h - 3 * t) / 2], [x, y + t, t, (h - 3 * t) / 2 + t / 2],
                 [x + t, y + h / 2 - t / 2, w - 2 * t, t]];
    for (let i = 0; i < 7; i++) R(seg[i][0], seg[i][1], seg[i][2], seg[i][3], (m >> i) & 1 ? on : off);
    if (ch === ':') { R(x + w / 2 - 1, y + h * 0.28, 2, 2, on); R(x + w / 2 - 1, y + h * 0.66, 2, 2, on); }
  }
  const mmss = s => {
    if (!isFinite(s) || s < 0) s = 0;
    const m = Math.floor(s / 60), q = Math.floor(s % 60);
    return (m < 10 ? '0' : '') + m + ':' + (q < 10 ? '0' : '') + q;
  };

  /** The keyed label under a point of the 480 x 386 room, for Rename. */
  const labelAt = p => { for (let i = F.labels.length - 1; i >= 0; i--) { const l = F.labels[i];
    if (p.x >= l.x && p.x <= l.x + l.bw && p.y >= l.y && p.y <= l.y + l.bh) return l; } return null; };

  return { R, TXT, MEAS, lab, labelAt, fitText, scrollOff, bevel, brushed, screw, unit, led, button, knob, digit, mmss, lift, clearFit: () => FITC.clear(), get FS() { return F.FS; } };
}
