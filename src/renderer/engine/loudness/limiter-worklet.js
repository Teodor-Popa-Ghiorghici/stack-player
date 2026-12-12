/* The last stage before the output (B12): the B07 look-ahead true-peak limiter, and the
   clip watch after it. Reports go to the main thread about ten times a second while sound
   flows: the deepest gain reduction, how many samples reached full scale, the sample peak.
   With the limiter off the audio passes untouched and undelayed; the clip watch stays. */
import { createLimiter } from '../../../shared/dsp/limiter.js';

const G = /** @type {any} */ (globalThis);
const REPORT_FRAMES = 4096;
/* a float sample at full scale is clipped by every integer output after it */
const FULL = 0.99999;

class StackLoudness extends G.AudioWorkletProcessor {
  constructor() {
    super();
    this.lim = createLimiter({ sampleRate: G.sampleRate, channels: 2, ceilingDb: -1 });
    this.on = true;
    this.since = 0;
    this.red = 0;
    this.clip = 0;
    this.peak = 0;
    this.port.onmessage = (/** @type {MessageEvent} */ e) => {
      if (e.data.cmd === 'limiter' && this.on !== !!e.data.on) {
        this.on = !!e.data.on;
        this.lim.reset();
      }
    };
    this.port.postMessage({ ev: 'latency', frames: this.lim.latency });
  }
  /** @param {Float32Array[][]} inputs @param {Float32Array[][]} outputs */
  process(inputs, outputs) {
    const inp = inputs[0] || [];
    const out = outputs[0];
    if (this.on) {
      this.lim.process(inp, out);
      const r = this.lim.blockReduction();
      if (r > this.red) this.red = r;
    } else
      for (let c = 0; c < out.length; c++) {
        const ic = inp[c] || inp[0];
        if (ic) out[c].set(ic);
        else out[c].fill(0);
      }
    let sound = false;
    for (let c = 0; c < out.length; c++) {
      const o = out[c];
      for (let i = 0; i < o.length; i++) {
        const a = o[i] < 0 ? -o[i] : o[i];
        if (a > this.peak) this.peak = a;
        if (a >= FULL) this.clip++;
        if (a > 1e-6) sound = true;
      }
    }
    this.since += out[0].length;
    if (this.since >= REPORT_FRAMES) {
      if (sound || this.red > 0 || this.clip > 0) this.port.postMessage({ ev: 'meter', red: this.red, clip: this.clip, peak: this.peak });
      this.since = 0;
      this.red = this.clip = this.peak = 0;
    }
    return true;
  }
}

G.registerProcessor('stack-loudness', StackLoudness);
