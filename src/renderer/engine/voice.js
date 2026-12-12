/* One voice of the player worklet: a decoded stream fed over a MessagePort, with credit
   flowing back to the decoder as frames are played. It keeps the last HIST_S seconds it has
   played, so a seek that lands inside what it holds (the last 8 s back, the 4 s buffered
   ahead) is a move within the buffer: no FFmpeg to start, which is most of a seek's cost,
   and on Windows more than half of it (B23). Plain script, no worklet globals: the rate
   comes from the player. */

const CREDIT_STEP_S = 0.5;
const SILENT = 0.001; /* -60 dBFS: smart crossfade's idea of silence */
const HIST_S = 8;

/** A few frames copied out of a voice, played once (the fade-out of what a seek leaves). */
export class Snippet {
  /** @param {Float32Array} lr interleaved left, right */
  constructor(lr) {
    this.lr = lr;
    this.i = 0;
    this.id = '';
    this.rgTo = 1;
  }
  /** @param {number[]} o */
  pull(o) {
    if (this.i >= this.lr.length) return false;
    o[0] = this.lr[this.i++];
    o[1] = this.lr[this.i++];
    return true;
  }
  close() {}
}

export class Voice {
  /** @param {any} m @param {number} rate @param {number} window frames */
  constructor(m, rate, window) {
    this.id = m.id;
    this.ch = m.channels || 2;
    this.port = m.port || null;
    /** @type {Float32Array[]} */
    this.chunks = [];
    /** @type {Float32Array[]} chunks already played, newest last: what a seek back moves into */
    this.hist = [];
    this.histFrames = 0;
    this.histMax = Math.round(HIST_S * rate);
    this.off = 0; /* sample offset in chunks[0] */
    this.buffered = 0; /* frames */
    this.played = 0;
    this.eof = !this.port;
    this.total = this.port ? -1 : Math.max(0, Math.round(m.silentFrames || 0));
    this.silent = !this.port;
    this.xfadeIn = !!m.xfadeIn;
    this.smart = !!m.smart;
    this.owed = 0;
    this.tail = -1; /* smart: silent frames at the end, once known */
    this.started = false;
    this.rg = this.rgTo = m.gain ?? 1; /* B12: ReplayGain, eased toward rgTo when it changes */
    if (this.port) {
      for (const d of m.pre || []) this.onPort(d);
      this.port.onmessage = (e) => this.onPort(e.data);
      const more = Math.round(window - (m.granted || 0));
      if (more > 0) this.port.postMessage({ type: 'credit', frames: more });
    }
    this.creditStep = Math.round(CREDIT_STEP_S * rate);
  }
  /** @param {any} d */
  onPort(d) {
    if (d.type === 'pcm') {
      this.chunks.push(d.data);
      this.buffered += d.data.length / this.ch;
    } else if (d.type === 'end') {
      this.eof = true;
      this.total = d.frames;
    } else if (d.type === 'error') {
      this.eof = true;
      this.total = this.played + this.buffered;
      this.error = d.message;
    }
  }
  remaining() {
    return this.total < 0 ? Infinity : this.total - this.played;
  }
  /** Writes the next frame into o[0], o[1]; false when nothing is buffered. @param {number[]} o */
  pull(o) {
    if (this.silent) {
      if (this.played >= this.total) return false;
      this.played++;
      o[0] = o[1] = 0;
      return true;
    }
    if (!this.buffered) return false;
    const c = this.chunks[0];
    if (this.rg !== this.rgTo) this.rg = Math.abs(this.rgTo - this.rg) < 1e-6 ? this.rgTo : this.rg + (this.rgTo - this.rg) * 0.002;
    o[0] = c[this.off] * this.rg;
    o[1] = (this.ch > 1 ? c[this.off + 1] : c[this.off]) * this.rg;
    this.off += this.ch;
    if (this.off >= c.length) this.retire();
    this.buffered--;
    this.played++;
    if (++this.owed >= this.creditStep && this.port) {
      this.port.postMessage({ type: 'credit', frames: this.owed });
      this.owed = 0;
    }
    return true;
  }
  /** The first chunk is used up: it joins the history, which keeps about HIST_S seconds. */
  retire() {
    const c = /** @type {Float32Array} */ (this.chunks.shift());
    this.off = 0;
    this.hist.push(c);
    this.histFrames += c.length / this.ch;
    while (this.hist.length > 1 && this.histFrames - this.hist[0].length / this.ch >= this.histMax) {
      this.histFrames -= /** @type {Float32Array} */ (this.hist.shift()).length / this.ch;
    }
  }
  /** The next `n` frames as interleaved left/right, without playing them (null for a silent voice). @param {number} n */
  snippet(n) {
    if (this.silent) return null;
    const out = new Float32Array(n * 2);
    let k = 0;
    for (let ci = 0, at = this.off; ci < this.chunks.length && k < n; ci++, at = 0) {
      const c = this.chunks[ci];
      for (; at < c.length && k < n; at += this.ch, k++) {
        out[k * 2] = c[at] * this.rg;
        out[k * 2 + 1] = (this.ch > 1 ? c[at + 1] : c[at]) * this.rg;
      }
    }
    return out;
  }
  /**
   * Moves the play position by `delta` frames within what is held. False (and nothing moved) when
   * the target is outside it: the caller then starts a new decode there.
   * @param {number} delta
   */
  moveBy(delta) {
    if (delta === 0) return true;
    if (this.silent) {
      const p = this.played + delta;
      if (p < 0 || p > this.total) return false;
      this.played = p;
      return true;
    }
    if (delta > 0) {
      if (delta > this.buffered) return false;
      let n = delta;
      while (n > 0) {
        const avail = (this.chunks[0].length - this.off) / this.ch;
        if (n >= avail) {
          n -= avail;
          this.retire();
        } else {
          this.off += n * this.ch;
          n = 0;
        }
      }
      this.owed += delta;
      if (this.port && this.owed >= this.creditStep) {
        this.port.postMessage({ type: 'credit', frames: this.owed });
        this.owed = 0;
      }
    } else {
      let n = -delta;
      const inChunk = this.off / this.ch;
      if (n > inChunk + this.histFrames) return false;
      if (n <= inChunk) this.off -= n * this.ch;
      else {
        n -= inChunk;
        for (;;) {
          const c = /** @type {Float32Array} */ (this.hist.pop());
          const f = c.length / this.ch;
          this.histFrames -= f;
          this.chunks.unshift(c);
          if (n <= f) {
            this.off = (f - n) * this.ch;
            break;
          }
          n -= f;
        }
      }
    }
    this.buffered -= delta;
    this.played += delta;
    return true;
  }
  /** Frames of silence at the end, when the whole end is buffered (smart crossfade). */
  trailingSilence() {
    if (this.tail >= 0 || !this.eof || this.silent) return Math.max(0, this.tail);
    let n = 0;
    outer: for (let k = this.chunks.length - 1; k >= 0; k--) {
      const c = this.chunks[k];
      const from = k === 0 ? this.off : 0;
      for (let i = c.length - 1; i >= from; i--) {
        if (Math.abs(c[i]) > SILENT) break outer;
        n++;
      }
    }
    this.tail = Math.floor(n / this.ch);
    return this.tail;
  }
  /** Drops leading silence that is already buffered (smart crossfade into this voice). */
  skipLeadingSilence(max) {
    const o = [0, 0];
    let n = 0;
    while (n < max && this.buffered) {
      const c = this.chunks[0];
      const a = Math.abs(c[this.off]), b = this.ch > 1 ? Math.abs(c[this.off + 1]) : a;
      if (a > SILENT || b > SILENT) break;
      this.pull(o);
      n++;
    }
    return n;
  }
  close() {
    this.hist = [];
    this.histFrames = 0;
    if (this.port) {
      this.port.postMessage({ type: 'close' });
      this.port.onmessage = null;
      this.port.close();
    }
    this.chunks = [];
    this.buffered = 0;
  }
}
