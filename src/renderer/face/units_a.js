/* The disc, the tray and the meters' faces (the gift's apps/hifi/index.js). */
import { drawLabel } from './art.js';

/** @param {any} X  the face's scope (face/index.js) */
export function createUnitsA(X) {
  const { g, P, S, hits } = X.F;
  const { R, TXT, MEAS, fitText, scrollOff, bevel, led, button, digit, mmss } = X.prims;
  /* ---- the disc ---------------------------------------------------------- */
  function drawDisc(cx, cy, rad, amp, bass) {
    const lift = S.disc;                              /* 1 = just changed, 0 = seated */
    const yy = cy - Math.sin(Math.min(1, lift) * Math.PI) * 14;
    /* the well it sits in */
    g.beginPath(); g.arc(cx, cy + 3, rad + 6, 0, Math.PI * 2); g.fillStyle = P.black; g.fill();
    R(cx - rad - 7, cy + 3, (rad + 7) * 2, rad + 10, P.black);
    const t = S.list[S.ix];
    const tint = P.amber;
    const freq = X.M.freq;

    /* radial spectrum, wrapped round the outside */
    if (S.style !== 2 && freq) {
      const bins = 64;
      for (let i = 0; i < bins; i++) {
        const f = freq[Math.floor(Math.pow(i / bins, 1.6) * 220) + 2] / 255;
        const a = (i / bins) * Math.PI * 2 - Math.PI / 2;
        const r0 = rad + 4, r1 = r0 + 2 + f * 13;
        for (let r = r0; r < r1; r += 2) {
          const px = cx + Math.cos(a) * r, py = yy + Math.sin(a) * r;
          R(px, py, 2, 2, r > r0 + (r1 - r0) * 0.7 ? P.white : tint);
        }
      }
    }
    /* the disc: stepped rotation, twenty-four positions to the turn */
    const stepA = Math.round(S.spin / (Math.PI * 2 / 24)) * (Math.PI * 2 / 24);
    g.save(); g.translate(cx, yy); g.rotate(stepA);
    g.beginPath(); g.arc(0, 0, rad, 0, Math.PI * 2); g.fillStyle = P.platter; g.fill();
    /* data side: concentric rings, drawn as steps so they alias on purpose */
    for (let r = rad - 2; r > 16; r -= 3) {
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
      g.strokeStyle = r % 6 ? P.groove : P.grooveDark; g.lineWidth = 1; g.stroke();
    }
    /* the sheen: one arc that sweeps, its width driven by how loud it is */
    const sw = 0.20 + amp * 0.85;
    g.globalAlpha = 0.16;
    g.beginPath(); g.arc(0, 0, rad * 0.60, S.sheen, S.sheen + sw);
    g.strokeStyle = '#ffffff'; g.lineWidth = rad * 0.80; g.stroke();
    g.globalAlpha = 0.34 + amp * 0.25;
    g.beginPath(); g.arc(0, 0, rad * 0.60, S.sheen + sw * 0.34, S.sheen + sw * 0.60);
    g.strokeStyle = '#ffffff'; g.lineWidth = rad * 0.82; g.stroke();
    g.globalAlpha = 1;
    /* prism edge, because a CD has one */
    g.beginPath(); g.arc(0, 0, rad - 1, S.sheen + sw, S.sheen + sw + 0.5);
    g.strokeStyle = 'rgba(120,255,200,0.55)'; g.lineWidth = 5; g.stroke();
    /* The art is printed on the disc, not stuck in the middle of it: it
       covers the whole face out to the rim and stops at the clamping
       ring, which is the one part of a disc that never carries ink. */
    if (t && (t.label || t.art)) {
      drawLabel(g, t, rad, 11, t.artMode || S.labelMode);       /* CROP, FIT or STRETCH, a hole for the hub */
      /* a hint of the pressing still reads through the ink */
      g.globalAlpha = 0.16;
      for (let r = rad - 3; r > 13; r -= 4) {
        g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
        g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.stroke();
      }
      g.globalAlpha = 1;
    }
    /* the clamping ring and the hole */
    g.beginPath(); g.arc(0, 0, 11, 0, Math.PI * 2); g.fillStyle = P.hub; g.fill();
    g.beginPath(); g.arc(0, 0, 11, 0, Math.PI * 2); g.strokeStyle = P.hubRing; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.arc(0, 0, 5, 0, Math.PI * 2); g.fillStyle = P.case_; g.fill();
    g.beginPath(); g.arc(0, 0, 4, 0, Math.PI * 2); g.fillStyle = P.black; g.fill();
    g.restore();
    /* the ring of light under it responds to bass */
    g.globalAlpha = 0.10 + bass * 0.5;
    g.beginPath(); g.arc(cx, cy + rad + 8, rad * 0.8, Math.PI, Math.PI * 2);
    g.fillStyle = tint; g.fill(); g.globalAlpha = 1;
  }

  /* ---- the tray ----------------------------------------------------------- */
  function drawTray(x, y, w, h) {
    bevel(x, y, w, h, P.black, P.case_, P.black);
    const open = S.tray;
    R(x + 2, y + 2, (w - 4) * open, h - 4, P.case_);
    if (open > 0.05) { R(x + 3, y + 4, (w - 6) * open, 2, P.brush);
      R(x + 3, y + h - 6, (w - 6) * open, 2, P.screw); }
    TXT({ k: open > 0.5 ? 'face:tray.open' : 'face:tray.closed' }, x + w / 2, y + h / 2 + 3,
        open > 0.5 ? P.amber : P.brush, 7, 'center', { x, y, w, h, max: w - 6 });
    hits.push({ k: 'btn', id: 'tray', x: x, y: y, w: w, h: h });
  }

  /* ---- meters -------------------------------------------------------------
     The needle is a second-order thing with a spring and some friction, so
     it overshoots a transient and settles back. That lag is the whole
     reason an analogue meter reads as analogue. */
  function drawVU(x, y, w, h, val, peak, label) {
    bevel(x, y, w, h, P.lcd, P.black, P.panelHi);
    R(x + 2, y + 2, w - 4, h - 4, P.vuFace);                 /* the cream face */
    const cx = x + w / 2, cy = y + h - 6, rad = Math.min(w / 2 - 5, h - 16);
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (1.20 + (i / 10) * 0.60);
      const hot = i > 7;
      R(cx + Math.cos(a) * rad - 1, cy + Math.sin(a) * rad - 1, 2, 2, hot ? P.vuHot : P.vuInk);
      if (i % 5 === 0) R(cx + Math.cos(a) * (rad - 4) - 1, cy + Math.sin(a) * (rad - 4) - 1, 2, 2, hot ? P.vuHot : P.vuInk);
    }
    TXT({ k: 'face:meter.vu' }, cx, y + h - 16, P.vuInk, 7, 'center', { x: cx - 16, y: y + h - 24, w: 32, h: 10, max: 32 });
    TXT(label, x + 4, y + 9, P.vuInk, 7);
    const a = Math.PI * (1.20 + Math.max(0, Math.min(1, val)) * 0.60);
    for (let r = 3; r < rad - 1; r++) R(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1, 1, P.vuNeedle);
    R(cx - 2, cy - 2, 4, 4, P.vuNeedle);
    const pa = Math.PI * (1.20 + Math.max(0, Math.min(1, peak)) * 0.60);
    R(cx + Math.cos(pa) * (rad - 1) - 1, cy + Math.sin(pa) * (rad - 1) - 1, 2, 2, P.vuHot);
    if (val > 0.86) led(x + w - 7, y + 8, true, P.red);
    /* B12: drawn only when lit, so a quiet face is the gift's face pixel for pixel */
    if (S.clip) led(x + w - 14, y + 8, true, P.red);
    if (S.limiting) led(x + w - 21, y + 8, true, P.amber);
  }

  function drawCorr(x, y, w, h) {
    bevel(x, y, w, h, P.black, P.case_, P.panelHi);
    TXT({ k: 'face:meter.phase' }, x + 4, y + 9, P.brushHi, 7, 'left', { x: x + 4, y: y + 1, w: w - 8, h: 10, max: w - 8 });
    const bx = x + 4, bw = w - 8, by = y + 13, bh = 6;
    R(bx, by, bw, bh, P.case_);
    for (let i = 0; i <= 4; i++) R(bx + (bw - 1) * (i / 4), by - 2, 1, 2, P.brush);
    const p = (S.corr + 1) / 2;
    R(bx + Math.max(0, Math.min(bw - 3, (bw - 3) * p)), by, 3, bh, S.corr < -0.2 ? P.red : S.corr < 0.35 ? P.amber : P.green);
    TXT('-1', bx, by + bh + 8, P.brush, 7);
    TXT('+1', bx + bw, by + bh + 8, P.brush, 7, 'right');
    TXT(S.corr >= 0 ? '+' + S.corr.toFixed(2) : S.corr.toFixed(2), bx + bw / 2, by + bh + 8, P.cyan, 7, 'center');
  }
  return { drawDisc, drawTray, drawVU, drawCorr };
}
