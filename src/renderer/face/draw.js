/* One frame of the whole face, and the face wearing the label (the gift's apps/hifi/index.js). */
import { EQ_BANDS, ROOMS } from '../engine/legacy/chain.js';
import { themeFrom, lerpTheme, palOfNamed } from '../../shared/palette/palette.js';
import { HFP } from '../../shared/palette/inks.js';

/** @param {any} X  the face's scope (face/index.js) */
export function createDraw(X) {
  const { g, P, S, hits } = X.F;
  const { R, TXT, fitText, unit, button, knob, lift } = X.prims;
  const { drawDisc, drawTray, drawVU, drawCorr } = X.unitsA;
  const { drawSpectrum, drawScope, drawScrub, drawLCD } = X.unitsB;
  const { drawList } = X.list;
  const { fracOf, expOn } = X.knobs;
  /* ---- one frame of the whole face -------------------------------------- */
  function draw() {
    X.fit();
    hits.length = 0;
    const t = S.list[S.ix];
    const tint = P.amber;

    R(0, 0, 480, 386, P.black);
    /* the room behind the rack, lit by whatever the bass is doing */
    if (S.glow > 0.01) {
      const gr = g.createRadialGradient(240, 90, 10, 240, 150, 300);
      gr.addColorStop(0, tint); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = Math.min(0.30, S.glow * 0.34); g.fillStyle = gr; g.fillRect(0, 0, 480, 386); g.globalAlpha = 1;
    }

    /* ---------- unit one: the transport ---------- */
    unit(4, 4, 472, 142, 'HOLYTRON CDP-1  ·  COMPACT DISC / DVD TRANSPORT');
    drawDisc(66, 80, 44, X.M.amp, X.M.bass);
    drawLCD(128, 18, 200, 58);
    button('prev', 128, 80, 30, 20, '|<<', false);
    button('play', 160, 80, 38, 20, S.playing ? '||' : '>', S.playing, tint);
    button('stop', 200, 80, 28, 20, '[ ]', false);
    button('next', 230, 80, 30, 20, '>>|', false);
    button('shuffle', 262, 80, 32, 20, 'SHF', S.shuffle);
    button('repeat', 296, 80, 32, 20, S.repeat === 2 ? 'RP1' : 'RPT', S.repeat > 0);
    drawTray(128, 104, 140, 20);
    button('fade', 270, 104, 28, 20, 'FADE', S.fade);
    button('auto', 300, 104, 28, 20, 'AUTO', S.auto);
    const hv = S.hover >= 0 ? S.list[S.hover] : null;
    TXT(fitText(S.note || (hv ? hv.name + '  \u2014  ' + hv.artist + (hv.album ? '  \u2014  ' + hv.album : '') : (t ? 'DISC ' + (S.ix + 1) + ' OF ' + S.list.length : 'LOAD A DISC TO BEGIN')), 204, 7),
        128, 138, S.note ? P.amber : hv ? P.brushHi : P.brush, 7);
    drawList(336, 16, 136, 124);

    /* ---------- unit two: the amplifier ---------- */
    unit(4, 150, 472, 132, 'HOLYTRON IA-8  ·  INTEGRATED AMPLIFIER / GRAPHIC EQUALISER');
    for (let i = 0; i < EQ_BANDS.length; i++) {
      const v = S.eq[i];
      knob('eq' + i, 26 + i * 38, 192, 14, fracOf('eq' + i), EQ_BANDS[i].label,
           (v > 0 ? '+' : '') + v.toFixed(1), expOn() ? P.red : tint);
    }
    const kt = expOn() ? P.red : undefined;
    knob('pre',   26, 248, 12, fracOf('pre'), 'TRIM', (S.pre > 0 ? '+' : '') + S.pre.toFixed(1), kt);
    knob('vol',   64, 248, 12, fracOf('vol'), 'VOL', Math.round(S.vol * 100) + '', kt);
    knob('bal',  102, 248, 12, fracOf('bal'), 'BAL', S.bal === 0 ? 'C' : (S.bal < 0 ? 'L' : 'R') + Math.round(Math.abs(S.bal) * 100), kt);
    knob('width',140, 248, 12, fracOf('width'), 'WIDTH', Math.round(S.width * 100) + '', kt);
    knob('speed',178, 248, 12, fracOf('speed'), 'SPEED', S.speed.toFixed(2), kt);
    knob('room', 216, 248, 12, fracOf('room'), 'ROOM', ROOMS[S.roomIx], kt);
    button('eqon',  236, 226, 44, 14, S.eqOn ? 'EQ  ON' : 'EQ BYP', S.eqOn);
    button('loud',  284, 226, 44, 14, 'LOUD', S.loud);
    button('bass',  236, 243, 44, 14, 'BASS+', S.bassBoost);
    button('mono',  284, 243, 44, 14, 'MONO', S.mono);
    button('tex',   236, 260, 44, 14, S.texture === 'off' ? 'NOISE' : S.texture.toUpperCase(), S.texture !== 'off');
    button('scan',  284, 260, 44, 14, 'CRT', S.scan);
    drawVU(338, 166, 64, 58, S.vuL, S.peakL, 'L');
    drawVU(406, 166, 64, 58, S.vuR, S.peakR, 'R');
    drawCorr(338, 228, 132, 46);

    /* ---------- unit three: the analyser ---------- */
    unit(4, 286, 472, 96, 'HOLYTRON SA-3  ·  REAL TIME SPECTRUM ANALYSER');
    drawSpectrum(12, 300, 340, 44);
    drawScope(12, 347, 340, 14);
    /* EXP was the gift's hidden buff (stack_lab); without buffs there is only the style button */
    button('style', 358, 300, 112, 14, ['MIRRORED', 'BARGRAPH', 'SCOPE'][S.style], false);
    button('roomsel', 358, 318, 112, 14, 'ROOM: ' + ROOMS[S.roomIx], S.roomIx > 0);
    button('ab', 358, 336, 112, 14, 'A/B — HOLD TO BYPASS', false);
    TXT('PRE ' + (S.pre > 0 ? '+' : '') + S.pre.toFixed(1) + 'dB   ' + Math.round(S.speed * 100) + '%',
        358, 358, P.brush, 7);
    drawScrub(12, 364, 458, 14);

    /* the glass, if it is switched on */
    if (S.searching && X.slot) {
      const r = X.cv.getBoundingClientRect(), wr = X.wrap.getBoundingClientRect(), k = r.width / 480, st = X.search.style, slot = X.slot;
      st.left = (r.left - wr.left + slot.x * k) + 'px'; st.top = (r.top - wr.top + slot.y * k) + 'px'; st.width = slot.w * k + 'px'; st.height = slot.h * k + 'px'; st.fontSize = 7 * X.prims.FS * k + 'px';
    }
    if (S.scan) {
      g.globalAlpha = 0.20;
      for (let y = 0; y < 386; y += 2) R(0, y, 480, 1, '#000000');
      g.globalAlpha = 1;
      const vg = g.createRadialGradient(240, 193, 120, 240, 193, 330);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
      g.fillStyle = vg; g.fillRect(0, 0, 480, 386);
    }
  }

  /* ---- the face wears the label ------------------------------------------
     Each disc has a palette (its picture's colours, or the tint it was given): the knobs' lights, the LCD, the scrubber, the glow and a little of the metal take it,
     and a change of disc fades from one face to the next instead of cutting. */
  /** @type {any} */ let thFrom = null;
  /** @type {any} */ let thTo = null;
  /** @type {any} */ let thKey = null;
  let thFade = 1;
  const themeOf = t => themeFrom(t && t.pal ? t.pal : palOfNamed(t ? t.tint : 'amber'), HFP);
  function theme(dt) {
    const t = S.list[S.ix], key = t ? (t.pal ? t.pal.a + t.pal.a2 : t.tint) : '';
    if (key !== thKey) { thKey = key; thFrom = Object.assign({}, P); thTo = themeOf(t); thFade = 0; }
    if (thFade >= 1) return;
    thFade = Math.min(1, thFade + dt * 3);
    Object.assign(P, lerpTheme(thFrom, thTo, thFade)); lift();
    X.onTheme(P);
  }
  return { draw, theme };
}
