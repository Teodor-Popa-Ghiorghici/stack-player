import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockers, decide, ampNeutral } from './route.js';
import { nativeStages, verdict } from './stages.js';

const P = { bal: 0, width: 1, mono: false, bassBoost: false, loud: false, texture: 'off' };
/** @param {string} id @param {boolean} active @param {boolean} [bp] */
const st = (id, active, bp = !active) => ({ id, label: id, active, bitPerfect: bp });

test('level stages and the path never block; shaping stages that are on do', () => {
  const web = [st('file', true, true), st('decode', true, true), st('replaygain', true), st('limiter', true), st('volume', true), st('amp', true), st('peq', false), st('out', true)];
  assert.deepEqual(blockers(web, P), []);
  assert.deepEqual(blockers([...web, st('peq', true)], P).map((s) => s.id), ['peq']);
  assert.deepEqual(blockers(web, { ...P, bassBoost: true }).map((s) => s.id), ['amp']);
  assert.equal(ampNeutral({ ...P, width: 0.5 }), false);
});

test('the route: shared by choice, else native unless missing, fallen or blocked', () => {
  const base = { mode: /** @type {const} */ ('bitperfect'), available: true, blockers: [], fallen: null };
  assert.deepEqual(decide(base), { native: true, why: null });
  assert.deepEqual(decide({ ...base, mode: 'shared' }), { native: false, why: null });
  assert.equal(decide({ ...base, available: false }).why, 'missing');
  assert.equal(decide({ ...base, fallen: 'busy' }).why, 'busy');
  assert.equal(decide({ ...base, blockers: [st('peq', true)] }).why, 'dsp');
});

test('native stages: lossless 24/96 untouched is all green; a conversion is amber and named', () => {
  const web = [st('file', true, true), st('decode', true, true), st('replaygain', true), st('peq', false), st('volume', true), st('out', true)];
  const own = { rate: 96000, channels: 2, bits: 24, container: 3, float: false };
  const d = { fmt: own, own, pad: false, convert: [], devContainer: 3 };
  const s = nativeStages({ web, d, mode: 'bitperfect', device: 'hw:0,0', api: 'ALSA' });
  assert.equal(verdict(s).bitPerfect, true);
  assert.deepEqual(s.map((x) => x.id), ['file', 'decode', 'replaygain', 'peq', 'volume', 'out']);
  assert.equal(s.find((x) => x.id === 'volume')?.detail, 'held at unity');
  const conv = nativeStages({ web, d: { ...d, fmt: { ...own, rate: 48000 }, convert: ['rate'] }, mode: 'exclusive', device: '', api: 'ALSA' });
  assert.deepEqual(verdict(conv).processed.map((x) => x.id), ['convert-rate', 'out']);
  const padded = nativeStages({ web, d: { ...d, devContainer: 4 }, mode: 'bitperfect', device: '', api: 'ALSA' });
  assert.ok(padded.some((x) => x.id === 'pad' && x.bitPerfect));
  assert.equal(verdict(padded).bitPerfect, true);
});

test('the verdict names what processes the sound', () => {
  assert.deepEqual(verdict([st('file', true, true), st('peq', true), st('out', true)]).processed.map((s) => s.id), ['peq', 'out']);
  assert.equal(verdict([]).bitPerfect, false);
});
