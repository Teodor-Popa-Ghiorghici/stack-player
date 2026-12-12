import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNativePlayer } from './player.js';

const tick = () => new Promise((r) => setTimeout(r, 5));
/** @param {Partial<import('../decode/info.js').SourceInfo>} o */
const info = (o = {}) => ({ codec: 'flac', rate: 1000, channels: 2, layout: 'stereo', sampleFormat: 's16', bits: 16, lossless: true, duration: 1, ...o });

/** A sidecar that takes `accept` formats and records what it was sent. */
function rig({ accept = (/** @type {any} */ f) => true, infos = /** @type {Record<string, any>} */ ({}) } = {}) {
  /** @type {string[]} */ const log = [];
  /** @type {any[]} */ const out = [];
  /** @type {any} */ let onEvent = null;
  let cur = '';
  const sc = {
    format: async (/** @type {any} */ f) => {
      const k = `${f.rate}/${f.bits}/${f.container}`;
      log.push(`F ${k}`);
      if (!accept(f)) return { ok: false, code: 'format', msg: 'no' };
      const kept = cur === k;
      cur = k;
      return { ok: true, ev: kept ? { kept: true } : { devContainer: f.container } };
    },
    write: async (/** @type {Buffer} */ b) => void log.push(String.fromCharCode(b[0])),
    stop: async () => void (log.push('X'), (cur = '')),
    quit: () => {},
    alive: () => true,
    stopsPending: () => 0,
  };
  const p = createNativePlayer({
    sidecar: (on) => ((onEvent = on), /** @type {any} */ (sc)),
    probe: async (path) => infos[path] || info(),
    trim: async () => null,
    /* 100 frames per file, in two chunks */
    feed: (o) => {
      void (async () => {
        await tick();
        await o.data(Buffer.alloc(50 * 4));
        await o.data(Buffer.alloc(50 * 4));
        o.end(100);
      })();
      return { stop() {} };
    },
    emit: (e) => out.push(e),
    log: () => {},
    retryMs: 1,
  });
  return { p, log, out, pos: (/** @type {number} */ n) => onEvent({ ev: 'pos', frames: n }), ev: (/** @type {any} */ e) => onEvent(e) };
}

test('open tries the device and lets it go', async () => {
  const r = rig();
  const o = await r.p.open({ id: 'a', path: 'a.flac', mode: 'bitperfect' });
  assert.equal(o.ok, true);
  assert.deepEqual(r.log, ['F 1000/16/2', 'X']);
});

test('gapless: the next voice follows on the open device, starts and drains by heard frames', async () => {
  const r = rig();
  await r.p.open({ id: 'a', path: 'a.flac', mode: 'bitperfect' });
  await r.p.play();
  await r.p.preload({ id: 'b', path: 'b.flac', mode: 'bitperfect' });
  await tick(); await tick(); await tick(); await tick(); // prettier-ignore
  assert.deepEqual(r.log.slice(2), ['F 1000/16/2', 'D', 'D', 'E', 'F 1000/16/2', 'D', 'D', 'E']);
  r.pos(50);
  assert.deepEqual(r.out.at(-1), { ev: 'pos', id: 'a', sec: 0.05 });
  r.pos(120);
  assert.ok(r.out.some((e) => e.ev === 'start' && e.id === 'b'));
  assert.deepEqual(r.out.at(-1), { ev: 'pos', id: 'b', sec: 0.02 });
  r.pos(200);
  assert.equal(r.out.at(-1).ev, 'drained');
});

test('bit-perfect: 16 bits go into a 32-bit slot when the card asks; nothing else', async () => {
  const r = rig({ accept: (f) => f.container === 4 });
  const o = await r.p.open({ id: 'a', path: 'a.flac', mode: 'bitperfect' });
  assert.equal(o.ok, true);
  assert.equal(/** @type {any} */ (o).pad, true);
  const r2 = rig({ accept: (f) => f.rate === 48000 });
  const o2 = await r2.p.open({ id: 'a', path: 'a.flac', mode: 'bitperfect' });
  assert.deepEqual([o2.ok, o2.code], [false, 'format']);
  /* exclusive converts instead, and says what it changed */
  const o3 = await r2.p.open({ id: 'a', path: 'a.flac', mode: 'exclusive' });
  assert.equal(o3.ok, true);
  assert.deepEqual(/** @type {any} */ (o3).convert, ['rate']);
});

test('pause releases the device and play resumes from the heard place', async () => {
  const r = rig();
  await r.p.open({ id: 'a', path: 'a.flac', mode: 'bitperfect' });
  await r.p.play();
  await tick(); await tick(); // prettier-ignore
  r.pos(30);
  const p = await r.p.pause();
  assert.equal(p.sec, 0.03);
  assert.equal(r.log.at(-1), 'X');
  await r.p.play();
  assert.equal(r.log.at(-1), 'F 1000/16/2');
});

test('a lost device is tried once more from the same place', async () => {
  const r = rig();
  await r.p.open({ id: 'a', path: 'a.flac', mode: 'bitperfect' });
  await r.p.play();
  await tick(); await tick(); // prettier-ignore
  r.pos(40);
  r.ev({ ev: 'error', code: 'device-lost', msg: 'unplugged' });
  assert.equal(r.out.at(-1).ev, 'recovering');
  await tick(); await tick(); await tick(); // prettier-ignore
  assert.equal(r.log.filter((x) => x.startsWith('F')).length, 3);
  assert.ok(!r.out.some((e) => e.ev === 'fallback'));
});

test('a format change at a join reopens; a refused one falls back to Shared', async () => {
  const r = rig({ accept: (f) => f.rate === 1000, infos: { 'b.flac': info({ rate: 2000 }) } });
  await r.p.open({ id: 'a', path: 'a.flac', mode: 'bitperfect' });
  await r.p.play();
  await r.p.preload({ id: 'b', path: 'b.flac', mode: 'bitperfect' });
  for (let i = 0; i < 6; i++) await tick();
  assert.ok(r.log.includes('F 2000/16/2'));
  const fb = r.out.find((e) => e.ev === 'fallback');
  assert.deepEqual([fb?.code, fb?.id], ['format', 'b']);
});
