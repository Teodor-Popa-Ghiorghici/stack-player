import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanBand, cleanProfile, importEqApo, exportEqApo, knobBands, KNOB_FREQS, KNOB_Q, matchDb, plan, profilePreampDb, MAX_BANDS } from './model.js';
import { EQ_BANDS, defaultParams } from '../chain/chain.js';
import { toneBands } from '../loudness/headroom.js';
import { headroomDb } from '../../../shared/dsp/preamp.js';

const data = (/** @type {string} */ f) => readFileSync(new URL(`../../../shared/dsp/testdata/${f}`, import.meta.url), 'utf8');
const base = { profile: null, on: true, knobs: [0, 0, 0, 0, 0, 0, 0, 0], knobsOn: true, compare: false, levelMatch: true, crossfeed: 0, swap: false, invert: /** @type {const} */ ('none'), sampleRate: 48000 };

test('the knobs are the legacy chain\'s filters, and B12 headroom sees the same bands', () => {
  assert.deepEqual([...KNOB_FREQS], EQ_BANDS.map((b) => b.f));
  EQ_BANDS.forEach((b) => b.q && assert.equal(b.q, KNOB_Q));
  const gains = [3, -2, 0, 4, 0, 0, -6, 5];
  const mine = knobBands(gains);
  const b12 = toneBands({ ...defaultParams(), eq: gains });
  assert.equal(mine.length, b12.length);
  mine.forEach((b, i) => {
    assert.equal(b.type, b12[i].type);
    assert.equal(b.freq, b12[i].freq);
    assert.equal(b.gain, b12[i].gain);
    assert.ok(Math.abs(b.q - b12[i].q) < 1e-12);
  });
  assert.deepEqual(knobBands([0, 0, 0, 0, 0, 0, 0, 0]), []);
  assert.deepEqual(knobBands([]), []);
});

test('bands and profiles from anywhere are made safe', () => {
  assert.deepEqual(cleanBand({ type: 'nope', freq: 5, gain: 99, q: 0 }), { type: 'peaking', freq: 10, gain: 24, q: 0.1 });
  assert.deepEqual(cleanBand({ type: 'lowshelf', freq: 'x', on: false }), { type: 'lowshelf', freq: 1000, gain: 0, q: Math.SQRT1_2, on: false });
  const p = cleanProfile({ bands: Array.from({ length: 30 }, () => ({ freq: 100 })), preamp: -100, auto: false });
  assert.equal(p.bands.length, MAX_BANDS);
  assert.equal(p.preamp, -30);
  assert.equal(p.auto, false);
  assert.deepEqual(cleanProfile(null), { name: '', bands: [], preamp: 0, auto: true });
});

test('AutoEq files import with their preamp and export back', () => {
  for (const f of ['autoeq-iem.txt', 'autoeq-open-back.txt', 'apo-handmade.txt']) {
    const r = importEqApo(data(f), f);
    assert.ok(r.profile.bands.length > 0, f);
    assert.ok(r.profile.preamp <= 0, f);
    const back = importEqApo(exportEqApo(r.profile), f).profile;
    assert.deepEqual(back.bands.map((b) => b.freq), r.profile.bands.map((b) => b.freq));
    assert.equal(back.preamp, r.profile.preamp);
  }
  const many = ['Preamp: -1 dB', ...Array.from({ length: 25 }, (_, i) => `Filter ${i + 1}: ON PK Fc ${100 + i * 10} Hz Gain 1 dB Q 1`)].join('\n');
  const r = importEqApo(many, 'x');
  assert.equal(r.profile.bands.length, 20);
  assert.equal(r.dropped, 5);
});

test('auto preamp: the file\'s preamp, lowered only when the curve still boosts', () => {
  const p = cleanProfile({ bands: [{ type: 'peaking', freq: 1000, gain: 6, q: 1 }], preamp: -2, auto: true });
  assert.ok(Math.abs(profilePreampDb(p, 48000) + 6) < 0.05);
  assert.equal(profilePreampDb({ ...p, auto: false }, 48000), -2);
  const cut = cleanProfile({ bands: [{ type: 'peaking', freq: 1000, gain: -6, q: 1 }], preamp: -1 });
  assert.equal(profilePreampDb(cut, 48000), -1);
  assert.ok(headroomDb(p.bands, 48000) + profilePreampDb(p, 48000) <= 1e-9);
});

test('level match: pink-noise loudness difference of the EQ, preamp included', () => {
  assert.equal(matchDb([], -3, 48000), -3);
  const shelf = [{ type: /** @type {const} */ ('lowshelf'), freq: 30000, gain: 6, q: Math.SQRT1_2 }];
  assert.ok(Math.abs(matchDb(shelf, -6, 48000)) < 0.6, String(matchDb(shelf, -6, 48000)));
  const notch = [{ type: /** @type {const} */ ('peaking'), freq: 1000, gain: -12, q: 4 }];
  const m = matchDb(notch, 0, 48000);
  assert.ok(m < 0 && m > -1.5, String(m));
});

test('plan: identity when nothing changes the samples', () => {
  assert.equal(plan(base).identity, true);
  const prof = importEqApo(data('autoeq-iem.txt'), 'iem').profile;
  assert.equal(plan({ ...base, profile: prof, on: false }).identity, true);
  assert.equal(plan({ ...base, knobs: [3, 0, 0, 0, 0, 0, 0, 0], knobsOn: false }).identity, true);
  const p = plan({ ...base, profile: prof });
  assert.equal(p.identity, false);
  assert.equal(p.bands.length, prof.bands.length);
  assert.ok(Math.abs(20 * Math.log10(p.gain) - profilePreampDb(prof, 48000)) < 1e-9);
  assert.equal(plan({ ...base, profile: prof, knobs: [3, 0, 0, 2, 0, 0, 0, 0] }).bands.length, prof.bands.length + 2);
  for (const o of [{ crossfeed: 2 }, { swap: true }, { invert: /** @type {const} */ ('left') }]) assert.equal(plan({ ...base, ...o }).identity, false);
});

test('plan: comparing takes the EQ out and matches the level (never above unity)', () => {
  const prof = importEqApo(data('autoeq-open-back.txt'), 'ob').profile;
  const p = plan({ ...base, profile: prof, compare: true });
  assert.deepEqual(p.bands, []);
  assert.ok(Math.abs(20 * Math.log10(p.gain) - Math.min(0, p.matchDb)) < 1e-9);
  assert.equal(plan({ ...base, profile: prof, compare: true, levelMatch: false }).identity, true);
  const boost = plan({ ...base, knobs: [6, 6, 6, 6, 6, 6, 6, 6], compare: true });
  assert.equal(boost.gain, 1);
});
