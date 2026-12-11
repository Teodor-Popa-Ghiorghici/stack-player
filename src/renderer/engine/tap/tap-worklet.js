/* AudioWorklet side of the output tap: a passthrough that, while recording, posts copies
   of every render quantum to the main thread. It never alters the signal, so leaving it
   in the chain costs one copy per quantum and nothing audible. */
/* global registerProcessor */
const Base = /** @type {any} */ (globalThis).AudioWorkletProcessor;

class StackTap extends Base {
  constructor() {
    super();
    this.recording = false;
    this.left = Infinity;
    /** @param {MessageEvent} e */
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.cmd === 'start') {
        this.recording = true;
        this.left = m.frames > 0 ? m.frames : Infinity;
      } else if (m.cmd === 'stop') this.finish();
    };
  }

  finish() {
    if (!this.recording) return this.port.postMessage({ done: true });
    this.recording = false;
    this.port.postMessage({ done: true });
  }

  /** @param {Float32Array[][]} inputs @param {Float32Array[][]} outputs */
  process(inputs, outputs) {
    const inp = inputs[0] || [];
    const out = outputs[0];
    for (let c = 0; c < out.length; c++) {
      if (inp[c]) out[c].set(inp[c]);
      else out[c].fill(0);
    }
    if (this.recording) {
      const n = Math.min(out[0].length, this.left);
      /* record what goes to the destination: the output, silence included */
      const block = out.map((ch) => ch.slice(0, n));
      this.port.postMessage({ block }, block.map((b) => b.buffer));
      this.left -= n;
      if (this.left <= 0) this.finish();
    }
    return true;
  }
}

/** @type {any} */ (globalThis).registerProcessor('stack-tap', StackTap);
