/* Speed with pitch kept (B26): sits between the player and the DSP chain. At ratio 1 (the
   default, and whenever "keep pitch" is off) the audio is copied untouched. */
import { createPitchShift } from '../../../shared/timestretch/pitchshift.js';

const G = /** @type {any} */ (globalThis);

class StackPitch extends G.AudioWorkletProcessor {
  constructor() {
    super();
    this.ps = createPitchShift({ sampleRate: G.sampleRate, channels: 2 });
    this.port.onmessage = (/** @type {MessageEvent} */ e) => {
      if (e.data.cmd === 'ratio') this.ps.setRatio(e.data.value);
    };
  }
  /** @param {Float32Array[][]} inputs @param {Float32Array[][]} outputs */
  process(inputs, outputs) {
    const i = inputs[0], o = outputs[0]; // prettier-ignore
    if (!i || !i.length) {
      for (const c of o) c.fill(0);
      return true;
    }
    for (let c = 0; c < o.length; c++) o[c].set(i[c] || i[0]);
    this.ps.process(o);
    return true;
  }
}

G.registerProcessor('stack-pitch', StackPitch);
