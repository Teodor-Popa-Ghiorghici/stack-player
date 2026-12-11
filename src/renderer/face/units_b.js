/* The analyser, the scope, the scrubber and the display (the gift's apps/hifi/index.js). */

/** @param {any} X  the face's scope (face/index.js) */
export function createUnitsB(X) {
  const { g, P, S, hits } = X.F;
  const { R, TXT, MEAS, fitText, scrollOff, bevel, led, button, digit, mmss } = X.prims;
  /* ---- analyser ------------------------------------------------------------ */
  function drawSpectrum(x, y, w, h) {
    R(x, y, w, h, P.black);
    for (let i = 0; i < w; i += 6) R(x + i, y, 1, h, P.grid);
    for (let i = 0; i < h; i += 6) R(x, y + i, w, 1, P.grid);
    const freq = X.M.freq, wave = X.M.wave;
    if (!freq) return;
    const t = S.list[S.ix];
    const tint = P.amber;
    const bars = 48, bw = Math.floor(w / bars);
    if (S.style === 0 || S.style === 1) {
      const mid = y + h / 2;
      for (let i = 0; i < bars; i++) {
        const lo = Math.floor(Math.pow(i / bars, 1.7) * 400) + 2;
        const hi = Math.max(lo + 1, Math.floor(Math.pow((i + 1) / bars, 1.7) * 400) + 2);
        let m = 0; for (let k = lo; k < hi && k < freq.length; k++) m = Math.max(m, freq[k]);
        const v = (m / 255) * (h / 2 - 2);
        const bx = x + i * bw + 1, ww = bw - 1;
        if (S.style === 0) {                       /* mirrored, top and bottom */
          for (let s = 0; s < v; s += 3) {
            const c = s > (h / 2) * 0.72 ? P.red : s > (h / 2) * 0.45 ? P.amber : tint;
            R(bx, mid - s - 2, ww, 2, c); R(bx, mid + s, ww, 2, c);
          }
          R(bx, mid - 1, ww, 1, P.case_);
        } else {                                   /* standing on the floor */
          for (let s = 0; s < v * 2; s += 3) {
            const c = s > h * 0.72 ? P.red : s > h * 0.45 ? P.amber : tint;
            R(bx, y + h - s - 3, ww, 2, c);
          }
        }
        /* peak hold: hangs, then falls */
        const pk = peakBar[i] = Math.max((peakBar[i] || 0) - 0.9, v);
        if (S.style === 0) { R(bx, mid - pk - 3, ww, 1, P.white); R(bx, mid + pk + 2, ww, 1, P.white); }
        else R(bx, y + h - pk * 2 - 4, ww, 1, P.white);
      }
    } else {                                       /* the scope, filling the pane */
      if (!wave) return;
      g.beginPath();
      for (let i = 0; i < w; i++) {
        const v = (wave[Math.floor(i / w * wave.length)] - 128) / 128;
        const py = y + h / 2 + v * (h / 2 - 3);
        if (i === 0) g.moveTo(x + i, py); else g.lineTo(x + i, py);
      }
      g.strokeStyle = tint; g.lineWidth = 2; g.stroke();
    }
  }
  const peakBar = [];

  function drawScope(x, y, w, h) {
    R(x, y, w, h, P.black);
    R(x, y + h / 2, w, 1, P.scopeAxis);
    const wave = X.M.wave;
    if (!wave) return;
    for (let i = 0; i < w; i += 2) {
      const v = (wave[Math.floor(i / w * wave.length)] - 128) / 128;
      const py = y + h / 2 + v * (h / 2 - 2);
      R(x + i, py - 1, 2, 2, P.cyan);
    }
  }

  /* the whole track's shape, and where in it we are */
  function drawScrub(x, y, w, h) {
    bevel(x, y, w, h, P.black, P.case_, P.panelHi);
    const pk = X.engine.peaks();
    if (S.list[S.ix] && pk) {
      const n = pk.length / 2, mid = y + h / 2;
      for (let i = 0; i < w - 4; i++) {
        const b = Math.floor(i / (w - 4) * n);
        const lo = pk[b * 2], hi = pk[b * 2 + 1];
        const played = (i / (w - 4)) <= (S.dur ? S.pos / S.dur : 0);
        const a = Math.max(1, (hi - lo) * (h / 2 - 2));
        R(x + 2 + i, mid - a / 2, 1, a, played ? P.amber : P.panelHi);
      }
      const px = x + 2 + (w - 4) * (S.dur ? S.pos / S.dur : 0);
      R(px, y + 1, 1, h - 2, P.white);
    } else TXT({ k: 'face:lcd.noDisc' }, x + w / 2, y + h / 2 + 3, P.brush, 7, 'center', { x, y, w, h, max: w - 6 });
    hits.push({ k: 'scrub', id: 'scrub', x: x, y: y, w: w, h: h });
  }

  /* ---- the display ---------------------------------------------------------- */
  function drawLCD(x, y, w, h) {
    bevel(x, y, w, h, P.lcd, P.black, P.panelHi);
    R(x + 2, y + 2, w - 4, h - 4, P.lcd);
    const t = S.list[S.ix];
    const title = t ? t.name : X.F.t(S.loading ? 'face:lcd.reading' : 'face:lcd.noDisc');
    /* marquee only when it will not fit, and it pauses at each end */
    g.save(); g.beginPath(); g.rect(x + 4, y + 4, w - 8, 12); g.clip();
    const tw = MEAS(title, 9);
    let tx = x + 6;
    if (tw > w - 12) {
      const span = tw - (w - 12) + 16;
      const cyc = (S.marquee % (span * 2 + 60));
      tx = x + 6 - (cyc < 30 ? 0 : cyc < span + 30 ? cyc - 30 : cyc < span + 60 ? span : span * 2 + 60 - cyc);
    }
    TXT(title, tx, y + 14, P.lcdOn, 9);
    g.restore();
    TXT(t ? fitText(t.artist + (t.album ? '  \u00B7  ' + t.album : ''), w - 12, 7) : '\u2014', x + 6, y + 25, P.lcdDim, 7);

    const el = mmss(S.pos), tot = mmss(S.dur);
    let dx = x + 6;
    for (let i = 0; i < el.length; i++) { digit(el[i], dx, y + 30, 9, 16, P.lcdOn, P.digOff); dx += el[i] === ':' ? 6 : 11; }
    TXT('/ ' + tot, dx + 4, y + 43, P.lcdDim, 7);

    const flags = [['play', S.playing], ['eq', S.eqOn], ['loud', S.loud], ['mono', S.mono],
                   ['repeat', S.repeat > 0], ['shuffle', S.shuffle]];
    /* the flags share the line left of the rate; each gets an even share when words run long */
    const rate = X.F.t('face:lcd.rate', { khz: Math.round(X.engine.ctx.sampleRate / 100) / 10 });
    const room = w - 18 - MEAS(rate, 7), share = room / flags.length;
    /* B19 (G6): the gift spaced the flags six pixels a letter; when the words fit that way
       they are placed exactly so (the Hi-Fi Rack matches the gift), else by measure */
    const keys = flags.map(f => ({ k: 'face:lcd.' + f[0] }));
    const step = keys.map(k => X.prims.lab(k).length * 6 + 6);
    const lastEnd = step.slice(0, -1).reduce((a, b) => a + b, 0) + MEAS(keys[keys.length - 1], 7);
    const gift = lastEnd <= w - 16 - MEAS(rate, 7) && keys.every((k, i) => MEAS(k, 7) <= step[i] - 2);
    let fx = x + 6;
    flags.forEach((f, i) => {
      const k = keys[i], max = gift ? step[i] - 2 : share - 4, fw = Math.min(MEAS(k, 7), max);
      TXT(k, fx, y + h - 5, f[1] ? P.lcdOn : P.lcdOff, 7, 'left', { x: fx, y: y + h - 13, w: fw, h: 10, max });
      fx += gift ? step[i] : Math.min(MEAS(k, 7) + 6, share);
    });
    TXT(rate, x + w - 6, y + h - 5, P.lcdDim, 7, 'right');
  }
  return { drawSpectrum, drawScope, drawScrub, drawLCD };
}
