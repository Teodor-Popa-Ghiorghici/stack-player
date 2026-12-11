import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinPlan, gainAt, clampSeconds } from './xfade.js';
import { buildStages } from './stages.js';
import { defaultParams } from './chain/chain.js';

const t = (/** @type {number} */ n, album = 'X') => ({ id: `t${n}`, path: '', title: '', artist: 'A', album, trackNo: n, duration: 60 });

test('join plan: fade off or an album in order is gapless; smart only when asked', () => {
  assert.deepEqual(joinPlan({ fade: false, mode: 'fixed', a: t(1), b: t(5) }), { xfade: false, smart: false });
  assert.deepEqual(joinPlan({ fade: true, mode: 'smart', a: t(1), b: t(2) }), { xfade: false, smart: false });
  assert.deepEqual(joinPlan({ fade: true, mode: 'smart', a: t(1), b: t(2, 'Y') }), { xfade: true, smart: true });
  assert.deepEqual(joinPlan({ fade: true, mode: 'fixed', a: t(3), b: t(1) }), { xfade: true, smart: false });
});

test('equal power: unity power all through; seconds clamped to 0.5..12', () => {
  for (const x of [0, 0.25, 0.5, 1]) {
    const [a, b] = gainAt(x);
    assert.ok(Math.abs(a * a + b * b - 1) < 1e-12);
  }
  assert.equal(clampSeconds(30), 12);
  assert.equal(clampSeconds(0), 0.5);
});

test('stages: format, resample and device rate changes are listed honestly', () => {
  const info = { codec: 'flac', rate: 96000, channels: 6, layout: '5.1', sampleFormat: 's32', bits: 24, lossless: true, duration: 1 };
  const s = buildStages({ info, absent: false, decodeRate: 48000, ctxRate: 48000, deviceRate: 44100, params: defaultParams(), device: '', sink: '' });
  const ids = s.map((x) => x.id);
  assert.deepEqual(ids, ['file', 'decode', 'downmix', 'resample', 'speed', 'eq', 'amp', 'room', 'volume', 'os-resample', 'out']);
  assert.equal(s[0].detail, 'flac, 96000 Hz, 24-bit, 5.1');
  assert.equal(s.find((x) => x.id === 'decode')?.bitPerfect, true);
  const plain = buildStages({ info: { ...info, rate: 48000, channels: 2, layout: 'stereo' }, absent: false, decodeRate: 48000, ctxRate: 48000, deviceRate: 48000, params: defaultParams(), device: '', sink: 'none' });
  assert.ok(!plain.some((x) => x.id === 'resample' || x.id === 'os-resample' || x.id === 'downmix'));
  assert.match(plain[plain.length - 1].label, /test sink/);
});
