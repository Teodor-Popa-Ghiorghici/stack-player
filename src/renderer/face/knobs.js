/* Hands on the front panel: the knobs, their throw and detents, and the EQ presets on 1-9
   (the gift's apps/hifi/index.js). */
import { EQ_BANDS } from '../engine/legacy/chain.js';

/** @param {Record<string, any>} S @param {(key: string, p?: Record<string, any>) => void} say */
export function createKnobs(S, say) {
  /* c is the knob's middle (where it clicks): a knob that has one is turned half as far again from it in each direction in EXPERIMENTAL MODE, one that starts at nothing (volume, room) half as far again at the top */
  const KNOBS = {
    vol:   { get: () => S.vol,   set: v => S.vol = v,   min: 0, max: 1,   step: 0.02, detent: null, c: null },
    pre:   { get: () => S.pre,   set: v => S.pre = v,   min: -12, max: 12, step: 0.5, detent: 0, c: 0 },
    bal:   { get: () => S.bal,   set: v => S.bal = v,   min: -1, max: 1,  step: 0.05, detent: 0, c: 0 },
    width: { get: () => S.width, set: v => S.width = v, min: 0, max: 2,   step: 0.05, detent: 1, c: 1 },
    speed: { get: () => S.speed, set: v => S.speed = v, min: 0.5, max: 1.5, step: 0.01, detent: 1, c: 1 },
    room:  { get: () => S.room,  set: v => S.room = v,  min: 0, max: 1,   step: 0.02, detent: null, c: null }
  };
  for (let i = 0; i < EQ_BANDS.length; i++) {
    (function (b) {
      KNOBS['eq' + b] = { get: () => S.eq[b], set: v => { S.eq[b] = v; }, min: -12, max: 12, step: 0.5, detent: 0, c: 0 };
    })(i);
  }
  /* EXPERIMENTAL MODE was a hidden buff of the gift's (stack_lab); there are no buffs here */
  const expOn = () => false;
  const spanOf = k => !expOn() ? [k.min, k.max] : k.c == null ? [k.min, k.max * 1.5] : [k.c - (k.c - k.min) * 1.5, k.c + (k.max - k.c) * 1.5];
  const fracOf = id => { const k = KNOBS[id], sp = spanOf(k); return (k.get() - sp[0]) / (sp[1] - sp[0]); };
  const nudge = (id, d) => {
    const k = KNOBS[id]; if (!k) return;
    const sp = spanOf(k);
    let v = k.get() + d * k.step;
    v = Math.max(sp[0], Math.min(sp[1], v));
    if (k.detent != null && Math.abs(v - k.detent) < k.step * 0.9) v = k.detent;   /* the click at the middle */
    k.set(Math.round(v * 1000) / 1000);
  };
  const setFrac = (id, f) => {
    const k = KNOBS[id]; if (!k) return;
    const sp = spanOf(k);
    let v = sp[0] + (sp[1] - sp[0]) * Math.max(0, Math.min(1, f));
    if (k.detent != null && Math.abs(v - k.detent) < (sp[1] - sp[0]) * 0.035) v = k.detent;
    k.set(Math.round(v / k.step) * k.step);
  };
  const EQ_PRESETS = {
    1: [0,0,0,0,0,0,0,0],                    2: [6,4.5,2,0,-1,0,2.5,4],
    3: [7,5,1,-2,-1.5,1,3,5],                4: [-2,-1,0,2,3.5,3,1.5,0],
    5: [4,3,0,-1,0,2,4,5.5],                 6: [0,0,-1,0,2,3,2,1],
    7: [8,6,2,-1,-2,-1,2,3],                 8: [-3,-2,0,1,2,2,3,4],
    9: [2,1,0,0,1,2,3,3]
  };
  /* the presets' names are words (face:preset.<n>), resolved when drawn */
  const PRESET_NAME = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, { k: 'face:preset.' + n }]));

  /* The key is the physical digit (Digit1 / Numpad1), not whatever character the layout makes of it:
     on a layout where 1-9 need Shift, or with a numpad, ev.key is not a digit and the key did nothing. */
  const digitOf = ev => {
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(ev.code || '');
    return m ? m[1] : (/^[1-9]$/.test(ev.key) ? ev.key : null);
  };
  function preset(n) {
    const pre = EQ_PRESETS[n]; if (!pre) return;
    S.preset = pre.slice();
    const wasOut = !S.eqOn;
    if (wasOut) { S.eqOn = true; }              /* a preset into a bypassed EQ is silent: put it in circuit */
    for (let i = 0; i < EQ_BANDS.length; i++) S.eq[i] = pre[i];
    say('face:note.preset', { n, preset: PRESET_NAME[n], wasOut: wasOut ? 'yes' : 'no' });
  }
  return { KNOBS, expOn, spanOf, fracOf, nudge, setFrac, preset, digitOf, EQ_PRESETS, PRESET_NAME };
}
