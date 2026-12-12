/* The player (AudioWorklet): voices in play order, each fed by its own FFmpeg over a
   MessagePort. The next voice starts on the exact frame the current one runs out (gapless),
   or overlaps it by the crossfade. Plain script: worklets cannot import our modules, so
   the crossfade curves here mirror xfade.js (which has the tests). */

/* worklet globals, typed loosely (TypeScript's DOM lib does not describe the worklet scope) */
const G = /** @type {any} */ (globalThis);
const Base = G.AudioWorkletProcessor;
const rate = () => /** @type {number} */ (G.sampleRate);
const frameNow = () => /** @type {number} */ (G.currentFrame);

/* decoded audio held ahead per voice: 4 s, or the crossfade plus 2 s (the end of a track
   must be in hand before its crossfade starts) */
const WINDOW_S = 4;
const CREDIT_STEP_S = 0.5;
const REPORT_FRAMES = 1024;
const DECLICK = 128; /* frames of crossfade when a seek or a jump replaces what plays */
const SILENT = 0.001; /* -60 dBFS: smart crossfade's idea of silence */

class Voice {
  /** @param {any} m @param {number} rate @param {number} window frames */
  constructor(m, rate, window) {
    this.id = m.id;
    this.ch = m.channels || 2;
    this.port = m.port || null;
    /** @type {Float32Array[]} */
    this.chunks = [];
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
    if (this.off >= c.length) {
      this.chunks.shift();
      this.off = 0;
    }
    this.buffered--;
    this.played++;
    if (++this.owed >= this.creditStep && this.port) {
      this.port.postMessage({ type: 'credit', frames: this.owed });
      this.owed = 0;
    }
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
    if (this.port) {
      this.port.postMessage({ type: 'close' });
      this.port.onmessage = null;
      this.port.close();
    }
    this.chunks = [];
    this.buffered = 0;
  }
}

class Player extends Base {
  constructor() {
    super();
    /** @type {Voice[]} */
    this.voices = [];
    /** @type {{v: Voice, left: number}[]} */
    this.fading = [];
    this.playing = false;
    this.gain = 0; /* pause/play ramp */
    this.speed = 1;
    this.phase = 0;
    this.xfade = 0; /* frames; 0 = gapless */
    this.fadePos = -1; /* frames into the current crossfade */
    this.fadeLen = 0;
    this.sinceReport = REPORT_FRAMES;
    this.wantSound = false;
    this.a = [0, 0], this.b = [0, 0], this.prev = [0, 0], this.cur = [0, 0]; // prettier-ignore
    this.port.onmessage = (e) => this.onCmd(e.data);
  }
  /** @param {any} m */
  onCmd(m) {
    if (m.cmd === 'voice') {
      const v = new Voice(m, rate(), Math.max(WINDOW_S * rate(), this.xfade + 2 * rate()));
      if (m.front) {
        /* a seek or a jump: what played fades out over a few ms instead of clicking */
        const old = this.voices.shift();
        if (old) this.fading.push({ v: old, left: DECLICK });
        /* a started next voice (mid-crossfade) is the track being replaced */
        const gone = m.keepNext ? this.voices.filter((x) => x.started) : this.voices.slice();
        this.retire(gone);
        this.voices.unshift(v);
        this.fadePos = -1;
        this.started(v, 0);
        this.wantSound = true;
      } else this.voices.push(v);
    } else if (m.cmd === 'skip') {
      /* the next button, with the next track already decoded: no wait for FFmpeg */
      const old = this.voices.shift();
      if (old) this.fading.push({ v: old, left: DECLICK });
      this.fadePos = -1;
      if (this.voices[0]) this.started(this.voices[0], 0);
    } else if (m.cmd === 'drop') {
      /* drop the queued voice (the queue changed); mid-crossfade it fades out instead */
      const gone = this.voices.slice(1).filter((x) => !m.id || x.id === m.id);
      this.retire(gone);
      if (gone.length) this.fadePos = -1;
    } else if (m.cmd === 'clear') {
      for (const x of [...this.voices.splice(0), ...this.fading.splice(0).map((f) => f.v)]) x.close();
      this.fadePos = -1;
    } else if (m.cmd === 'play') this.playing = this.wantSound = true;
    else if (m.cmd === 'pause') this.playing = false;
    else if (m.cmd === 'speed') this.speed = m.value;
    else if (m.cmd === 'xfade') this.xfade = Math.max(0, Math.round(m.frames));
    else if (m.cmd === 'gain') for (const x of [...this.voices, ...this.fading.map((f) => f.v)]) if (x.id === m.id) x.rgTo = m.value;
  }
  /** Takes voices out of the play order: a heard one fades out, a silent one just closes. @param {Voice[]} gone */
  retire(gone) {
    this.voices = this.voices.filter((x) => !gone.includes(x));
    for (const x of gone) (x.started ? this.fading.push({ v: x, left: DECLICK }) : x.close());
  }
  /** @param {Voice} v @param {number} i */
  started(v, i) {
    v.started = true;
    this.port.postMessage({ ev: 'start', id: v.id, at: frameNow() + i });
    this.sinceReport = 0;
  }
  /** One source frame of the play order (with the crossfade) into o. */
  next(o) {
    const v = this.voices[0];
    if (!v) return false;
    if (!v.started) this.started(v, 0);
    const n = this.voices[1];
    if (n && n.xfadeIn && this.xfade > 0 && this.fadePos < 0) {
      const end = v.remaining() - (n.smart ? v.trailingSilence() : 0);
      if (end <= this.xfade && end !== Infinity) {
        this.fadeLen = Math.max(1, end);
        this.fadePos = 0;
        if (n.smart) n.skipLeadingSilence(Math.round(rate() * 5));
        this.started(n, 0);
      }
    }
    if (this.fadePos >= 0 && n) {
      const t = this.fadePos / this.fadeLen;
      const ga = Math.cos((t * Math.PI) / 2), gb = Math.sin((t * Math.PI) / 2);
      const ha = this.fadePos < this.fadeLen && v.pull(this.a);
      const hb = n.pull(this.b);
      o[0] = (ha ? this.a[0] * ga : 0) + (hb ? this.b[0] * gb : 0);
      o[1] = (ha ? this.a[1] * ga : 0) + (hb ? this.b[1] * gb : 0);
      if (++this.fadePos >= this.fadeLen) this.finish(v);
      return ha || hb;
    }
    if (v.pull(o)) return true;
    if (v.remaining() <= 0) {
      this.finish(v);
      return this.next(o);
    }
    return false; /* buffer ran dry: the decoder is late */
  }
  /** @param {Voice} v */
  finish(v) {
    this.voices.shift();
    v.close();
    this.fadePos = -1;
    this.port.postMessage({ ev: 'ended', id: v.id, error: v.error || null });
    const n = this.voices[0];
    if (n && !n.started) this.started(n, 0);
    if (!n) this.port.postMessage({ ev: 'drained' });
  }
  process(_in, outputs) {
    const out = outputs[0];
    const L = out[0], R = out[1] || out[0];
    const len = L.length;
    for (let i = 0; i < len; i++) {
      const target = this.playing ? 1 : 0;
      if (this.gain !== target) this.gain = target > this.gain ? Math.min(1, this.gain + 1 / 256) : Math.max(0, this.gain - 1 / 256);
      let l = 0, r = 0; // prettier-ignore
      if (this.gain > 0) {
        let ok;
        if (this.speed === 1) {
          ok = this.next(this.cur);
          l = ok ? this.cur[0] : 0;
          r = ok ? this.cur[1] : 0;
        } else {
          /* varispeed (pitch follows, as on a turntable): linear interpolation */
          this.phase += this.speed;
          while (this.phase >= 1) {
            this.prev[0] = this.cur[0];
            this.prev[1] = this.cur[1];
            if (!this.next(this.cur)) this.cur[0] = this.cur[1] = 0;
            this.phase -= 1;
          }
          l = this.prev[0] + (this.cur[0] - this.prev[0]) * this.phase;
          r = this.prev[1] + (this.cur[1] - this.prev[1]) * this.phase;
        }
        if (this.gain < 1) {
          l *= this.gain;
          r *= this.gain;
        }
      }
      for (let k = this.fading.length - 1; k >= 0; k--) {
        const f = this.fading[k];
        const g = f.left / DECLICK;
        if (f.v.pull(this.a)) {
          l += this.a[0] * g;
          r += this.a[1] * g;
        }
        if (--f.left <= 0) {
          f.v.close();
          this.fading.splice(k, 1);
        }
      }
      L[i] = l;
      R[i] = r;
      /* the first sample heard after play or a seek: perf measures latency from it */
      if (this.wantSound && (l !== 0 || r !== 0) && (this.fading.length === 0 || this.gain === 1)) {
        this.wantSound = false;
        this.port.postMessage({ ev: 'sound', at: frameNow() + i });
      }
    }
    /* during a crossfade the clock already follows the incoming voice */
    const v = this.fadePos >= 0 && this.voices[1] ? this.voices[1] : this.voices[0];
    if (this.playing && v && (this.sinceReport += len) >= REPORT_FRAMES) {
      this.sinceReport = 0;
      this.port.postMessage({ ev: 'pos', id: v.id, played: v.played, at: frameNow() + len });
    }
    return true;
  }
}

G.registerProcessor('stack-player', Player);
