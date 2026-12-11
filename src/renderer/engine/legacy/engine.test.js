/* LegacyEngine against a fake AudioContext whose clock the test moves: the contract's
   queue, clock, pause and seek, the end-of-disc plan (crossfade, repeat, stop), and a disc
   that will not decode being skipped. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLegacyEngine } from './engine.js';

/* any node: every method is a no-op, every param is settable */
const param = () => ({
  value: 0,
  setTargetAtTime() {},
  setValueAtTime() {},
  linearRampToValueAtTime() {},
  cancelScheduledValues() {},
});
const node = () =>
  new Proxy(
    {},
    {
      get(o, k) {
        if (k in o) return /** @type {any} */ (o)[k];
        if (['gain', 'frequency', 'Q', 'pan', 'playbackRate'].includes(String(k)))
          return /** @type {any} */ ((o)[k] = param());
        if (k === 'fftSize' || k === 'frequencyBinCount') return 32;
        return () => {};
      },
      set(o, k, v) {
        /** @type {any} */ (o)[k] = v;
        return true;
      },
    },
  );
function fakeCtx() {
  const c = {
    currentTime: 0,
    sampleRate: 1000,
    state: 'running',
    destination: node(),
    resume: async () => {},
    close: async () => {},
    createBuffer: (/** @type {number} */ ch, /** @type {number} */ n) => ({
      length: n,
      numberOfChannels: ch,
      duration: n / 1000,
      getChannelData: () => new Float32Array(n),
    }),
    decodeAudioData(/** @type {ArrayBuffer} */ ab, /** @type {any} */ ok, /** @type {any} */ bad) {
      const secs = new DataView(ab).getUint8(0);
      if (!secs) return bad(new Error('not audio'));
      ok(c.createBuffer(2, secs * 1000));
    },
  };
  return new Proxy(c, { get: (o, k) => (k in o ? /** @type {any} */ (o)[k] : () => node()) });
}
/** a file of `secs` seconds (0: one that will not decode); null: no file at all */
const T = (/** @type {string} */ id, /** @type {number | null} */ secs, dur = 100) => ({
  id,
  path: `/m/${id}`,
  title: id,
  artist: 'a',
  album: 'b',
  duration: dur,
  secs,
});

function setup() {
  const ctx = /** @type {any} */ (fakeCtx());
  const e = /** @type {any} */ (
    createLegacyEngine({
      ctx,
      source: async (/** @type {any} */ t) =>
        t.secs == null ? null : new Uint8Array([t.secs]).buffer,
    })
  );
  const tick = (/** @type {number} */ s) => {
    ctx.currentTime += s;
    return e.clock();
  };
  return { ctx, e, tick };
}

test('queue, play, clock, pause, seek', async () => {
  const { e, tick } = setup();
  assert.equal(e.state(), 'idle');
  await e.queue.set([T('a', 10), T('b', 10)], 0);
  assert.equal(e.state(), 'paused');
  assert.equal(e.duration(), 10, 'a decoded disc is as long as its audio');
  await e.play();
  assert.equal(e.state(), 'playing');
  assert.ok(Math.abs(tick(2) - 2) < 1e-9);
  e.pause();
  tick(5);
  assert.ok(Math.abs(e.clock() - 2) < 1e-9, 'paused, the clock stands');
  e.seek(7);
  assert.equal(e.clock(), 7);
  await e.queue.next();
  assert.equal(e.current().id, 'b');
  await e.queue.prev();
  assert.equal(e.current().id, 'a');
  e.close();
});

test('the end of a disc: crossfade into the next, then stop at the end of a one-disc queue', async () => {
  const { e, tick } = setup();
  await e.queue.set([T('a', 4), T('b', 4)], 0);
  await e.play();
  tick(1);
  await new Promise((r) => setTimeout(r, 0)); /* the preload */
  tick(2.0);
  assert.equal(e.current().id, 'b', 'crossed into the next disc before the end');
  assert.equal(e.state(), 'playing');
  await e.queue.set([T('c', 2)], 0);
  await e.play();
  tick(2.5);
  assert.equal(e.state(), 'ended');
  e.close();
});

test('repeat one plays the disc again; a disc with no file plays as timed silence', async () => {
  const { e, tick } = setup();
  e.setParam('transport', 'repeat', 2);
  await e.queue.set([T('s', null, 3), T('x', 3)], 0);
  assert.equal(e.duration(), 3, 'silence lasts as long as the tags say');
  await e.play();
  tick(3.1);
  await new Promise((r) => setTimeout(r, 0)); /* play() again is async */
  assert.equal(e.current().id, 's');
  assert.ok(e.clock() < 0.5, `started again (${e.clock()})`);
  e.close();
});

test('a disc that will not decode is skipped when played', async () => {
  const { e } = setup();
  await e.queue.set([T('bad', 0), T('good', 5)], 0);
  assert.equal(e.state(), 'error');
  await e.play();
  assert.equal(e.current().id, 'good');
  assert.equal(e.state(), 'playing');
  e.close();
});
