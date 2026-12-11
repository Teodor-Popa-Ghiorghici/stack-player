/* The worklet in Node: its globals stubbed, voices fed through fake ports. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const G = /** @type {any} */ (globalThis);
/** @type {any} */
let Player;
G.sampleRate = 1000;
G.currentFrame = 0;
G.AudioWorkletProcessor = class {
  constructor() {
    /** @type {any[]} */
    this.sent = [];
    this.port = { postMessage: (/** @type {any} */ m) => this.sent.push(m), onmessage: null };
  }
};
G.registerProcessor = (/** @type {string} */ _n, /** @type {any} */ c) => (Player = c);
await import('./player-worklet.js');

function port() {
  return { sent: /** @type {any[]} */ ([]), postMessage(/** @type {any} */ m) { this.sent.push(m); }, onmessage: /** @type {any} */ (null), close() {} };
}
/** mono ramp of n frames starting at v0 (values v0, v0+1, ...), sent in chunks, then end */
function feed(/** @type {any} */ p, /** @type {number} */ n, /** @type {number} */ v0) {
  for (let i = 0; i < n; i += 50) {
    const k = Math.min(50, n - i);
    p.onmessage({ data: { type: 'pcm', data: Float32Array.from({ length: k }, (_, j) => (v0 + i + j) / 1e4) } });
  }
  p.onmessage({ data: { type: 'end', frames: n } });
}
/** runs `blocks` render quanta, returns the left channel */
function render(/** @type {any} */ w, /** @type {number} */ blocks) {
  const out = [];
  for (let b = 0; b < blocks; b++) {
    const L = new Float32Array(128), R = new Float32Array(128);
    w.process([], [[L, R]]);
    G.currentFrame += 128;
    out.push(...L);
  }
  return out;
}

test('gapless: the next voice starts on the very next frame, every sample once', () => {
  const w = new Player();
  const a = port(), b = port();
  w.onCmd({ cmd: 'voice', id: 'a', port: a, channels: 1, front: true });
  w.onCmd({ cmd: 'voice', id: 'b', port: b, channels: 1 });
  feed(a, 300, 1);
  feed(b, 300, 301);
  w.gain = 1; /* skip the play ramp */
  w.onCmd({ cmd: 'play' });
  const out = render(w, 5).slice(0, 600);
  assert.deepEqual(out.map((x) => Math.round(x * 1e4)), Array.from({ length: 600 }, (_, i) => i + 1));
  const ev = w.sent.map((/** @type {any} */ m) => m.ev + (m.id ? ':' + m.id : ''));
  assert.ok(ev.includes('start:b') && ev.includes('ended:a') && ev.includes('drained'));
  assert.ok(a.sent.some((m) => m.type === 'credit'), 'credit goes back to the decoder');
});

test('crossfade: the incoming voice starts xfade frames before the end, equal power', () => {
  const w = new Player();
  const a = port(), b = port();
  w.onCmd({ cmd: 'xfade', frames: 100 });
  w.onCmd({ cmd: 'voice', id: 'a', port: a, channels: 1, front: true });
  w.onCmd({ cmd: 'voice', id: 'b', port: b, channels: 1, xfadeIn: true });
  /* constant levels so the gains can be read off */
  a.onmessage({ data: { type: 'pcm', data: new Float32Array(400).fill(0.5) } });
  a.onmessage({ data: { type: 'end', frames: 400 } });
  b.onmessage({ data: { type: 'pcm', data: new Float32Array(400).fill(0.5) } });
  b.onmessage({ data: { type: 'end', frames: 400 } });
  w.gain = 1;
  w.onCmd({ cmd: 'play' });
  const out = render(w, 6);
  assert.equal(out[299], 0.5);
  assert.ok(Math.abs(out[350] - 0.5 * (Math.cos(Math.PI / 4) + Math.sin(Math.PI / 4))) < 0.02, `mid-fade ${out[350]}`);
  assert.equal(out[450], 0.5);
  /* the whole thing is 400 + 400 - 100 frames long */
  assert.equal(out[699], 0.5);
  assert.equal(out[700], 0);
});

test('a silent voice (no file) plays its length in zeros and ends', () => {
  const w = new Player();
  w.onCmd({ cmd: 'voice', id: 's', port: null, front: true, silentFrames: 200 });
  w.onCmd({ cmd: 'play' });
  render(w, 3);
  assert.ok(w.sent.some((/** @type {any} */ m) => m.ev === 'drained'));
});

test('pause ramps down and holds the position; speed 2 reads twice as fast', () => {
  const w = new Player();
  const a = port();
  w.onCmd({ cmd: 'voice', id: 'a', port: a, channels: 1, front: true });
  feed(a, 5000, 0);
  w.onCmd({ cmd: 'play' });
  render(w, 4);
  w.onCmd({ cmd: 'pause' });
  render(w, 4);
  const v = w.voices[0];
  const held = v.played;
  render(w, 4);
  assert.equal(v.played, held, 'paused');
  w.onCmd({ cmd: 'speed', value: 2 });
  w.onCmd({ cmd: 'play' });
  render(w, 2);
  assert.ok(v.played - held >= 2 * 256 - 2, `speed 2: ${v.played - held}`);
});

test('drop by id removes only that voice; a seek mid-crossfade replaces the incoming voice', () => {
  const w = new Player();
  const a = port(), b = port(), c = port(), s = port();
  w.onCmd({ cmd: 'voice', id: 'a', port: a, channels: 1, front: true });
  w.onCmd({ cmd: 'voice', id: 'b', port: b, channels: 1 });
  w.onCmd({ cmd: 'voice', id: 'c', port: c, channels: 1 });
  w.onCmd({ cmd: 'drop', id: 'b' });
  assert.deepEqual(w.voices.map((/** @type {any} */ v) => v.id), ['a', 'c']);
  w.voices[1].started = true; /* as if c were fading in */
  w.onCmd({ cmd: 'voice', id: 's', port: s, channels: 1, front: true, keepNext: true });
  assert.deepEqual(w.voices.map((/** @type {any} */ v) => v.id), ['s']);
  assert.equal(w.fadePos, -1);
});
