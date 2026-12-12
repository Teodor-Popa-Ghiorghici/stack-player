/* The parametric EQ stage (B17), between the headroom gain and the legacy chain: preamp,
   up to 20 profile bands plus the 8 knobs (B07 biquads, float64 state), Bauer crossfeed,
   channel swap, polarity. An identity plan copies the samples untouched, so a bypassed EQ
   is bit-perfect. A new plan crossfades from the old one over 10 ms: a coefficient jump
   in a running IIR clicks. */
import { createChain } from '../../../shared/dsp/biquad.js';
import { createCrossfeed } from '../../../shared/dsp/crossfeed.js';

const G = /** @type {any} */ (globalThis);
const FADE_S = 0.01;

/** @param {any} p */
function makeRunner(p) {
  return {
    p,
    L: createChain(p.bands, G.sampleRate),
    R: createChain(p.bands, G.sampleRate),
    cf: createCrossfeed(p.crossfeed, G.sampleRate),
    sl: p.invert === 'left' || p.invert === 'both' ? -1 : 1,
    sr: p.invert === 'right' || p.invert === 'both' ? -1 : 1,
  };
}

/** Runs one plan over a block in place. @param {ReturnType<typeof makeRunner>} r @param {Float32Array} l @param {Float32Array} rr */
function run(r, l, rr) {
  const g = r.p.gain;
  if (g !== 1) for (let i = 0; i < l.length; i++) (l[i] *= g), (rr[i] *= g);
  if (r.p.bands.length) r.L.process(l), r.R.process(rr);
  if (r.cf.active) r.cf.process(l, rr);
  if (r.p.swap) for (let i = 0; i < l.length; i++) { const t = l[i]; l[i] = rr[i]; rr[i] = t; } // prettier-ignore
  if (r.sl < 0) for (let i = 0; i < l.length; i++) l[i] = -l[i];
  if (r.sr < 0) for (let i = 0; i < rr.length; i++) rr[i] = -rr[i];
}

class StackEq extends G.AudioWorkletProcessor {
  constructor() {
    super();
    /** @type {ReturnType<typeof makeRunner> | null} */
    this.cur = null; /* null: identity */
    /** @type {ReturnType<typeof makeRunner> | null | undefined} undefined: no fade running */
    this.old = undefined;
    this.fade = 0;
    this.fadeN = Math.max(1, Math.round(FADE_S * G.sampleRate));
    this.buf = [new Float32Array(128), new Float32Array(128)];
    this.port.onmessage = (/** @type {MessageEvent} */ e) => {
      if (e.data.cmd !== 'plan') return;
      const next = e.data.plan.identity ? null : makeRunner(e.data.plan);
      this.old = this.cur;
      this.cur = next;
      this.fade = e.data.now ? this.fadeN : 0;
      if (e.data.now) this.old = undefined;
    };
  }
  /** @param {number} n */
  scratch(n) {
    /* render quanta are 128 frames today; anything else gets buffers of its own size */
    if (this.buf[0].length !== n) this.buf = this.buf.map(() => new Float32Array(n));
    return this.buf;
  }
  /** @param {Float32Array[][]} inputs @param {Float32Array[][]} outputs */
  process(inputs, outputs) {
    const inp = inputs[0];
    const out = outputs[0];
    const oL = out[0];
    const oR = out[1] || out[0];
    if (!inp || !inp.length) {
      oL.fill(0);
      oR.fill(0);
      return true;
    }
    const iL = inp[0];
    const iR = inp[1] || inp[0];
    oL.set(iL);
    oR.set(iR);
    if (this.old === undefined) {
      if (this.cur) run(this.cur, oL, oR);
      return true;
    }
    /* fading: the old plan's output under the new one's */
    const [aL, aR] = this.scratch(oL.length);
    aL.set(iL);
    aR.set(iR);
    if (this.old) run(this.old, aL, aR);
    if (this.cur) run(this.cur, oL, oR);
    for (let i = 0; i < oL.length; i++) {
      const w = Math.min(1, (this.fade + i + 1) / this.fadeN);
      oL[i] = aL[i] + (oL[i] - aL[i]) * w;
      oR[i] = aR[i] + (oR[i] - aR[i]) * w;
    }
    this.fade += oL.length;
    if (this.fade >= this.fadeN) this.old = undefined;
    return true;
  }
}

G.registerProcessor('stack-eq', StackEq);
