/* B26 live meters, on a branch off the master (they hear what the analysers hear): BS.1770
   momentary, short-term and integrated loudness, true peak, L/R correlation, and a thinned
   set of L/R pairs for the goniometer. Reports about ten times a second. Passes nothing on. */
import { createLoudnessMeter } from '../../shared/dsp/r128.js';
import { createTruePeakMeter, toDb } from '../../shared/dsp/truepeak.js';
import { correlation } from '../../shared/analysis/gonio.js';

const G = /** @type {any} */ (globalThis);
const REPORT = 4096;
const POINTS = 512;

class StackMeter extends G.AudioWorkletProcessor {
  constructor() {
    super();
    this.lm = createLoudnessMeter({ sampleRate: G.sampleRate, channels: 2 });
    this.tp = createTruePeakMeter(2);
    this.since = 0;
    this.L = new Float32Array(REPORT);
    this.R = new Float32Array(REPORT);
    this.port.onmessage = (/** @type {MessageEvent} */ e) => e.data?.cmd === 'reset' && (this.lm.reset(), this.tp.reset());
  }
  /** @param {Float32Array[][]} inputs */
  process(inputs) {
    const i = inputs[0];
    if (!i || !i.length) return true;
    const l = i[0], r = i[1] || i[0]; // prettier-ignore
    this.lm.push([l, r]);
    this.tp.push([l, r]);
    this.L.set(l, this.since);
    this.R.set(r, this.since);
    this.since += l.length;
    if (this.since >= REPORT) {
      const step = REPORT / POINTS;
      const pts = new Float32Array(POINTS * 2);
      for (let k = 0; k < POINTS; k++) (pts[2 * k] = this.L[k * step]), (pts[2 * k + 1] = this.R[k * step]); // prettier-ignore
      this.port.postMessage({ m: this.lm.momentary(), s: this.lm.shortTerm(), i: this.lm.integrated(), lra: this.lm.range(), tp: toDb(this.tp.value()), corr: correlation(this.L, this.R), pts }, [pts.buffer]);
      this.since = 0;
    }
    return true;
  }
}

G.registerProcessor('stack-meter', StackMeter);
