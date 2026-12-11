import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLoudnessMeter, albumLoudness } from './r128.js';
import { tones } from './testdata/signals.js';

/* EBU Tech 3341 minimum-requirements cases (and Tech 3342 for LRA), generated here.
   Tolerance: 0.1 LU for loudness, 1 LU for LRA, as the documents state. */

/** @param {number} sr @param {Float32Array[]} planar @param {number[]} [weights] */
function measure(sr, planar, weights) {
  const m = createLoudnessMeter({ sampleRate: sr, channels: planar.length, weights });
  /* feed in odd-sized chunks so sub-block bookkeeping across pushes is exercised */
  for (let i = 0; i < planar[0].length; i += 1237)
    m.push(planar.map((c) => c.subarray(i, i + 1237)));
  return m;
}
const stereo = (/** @type {Float32Array} */ x) => [x, x];
const near = (/** @type {number} */ got, /** @type {number} */ want, tol = 0.1) =>
  assert.ok(Math.abs(got - want) <= tol, `got ${got.toFixed(3)}, want ${want} ±${tol}`);

for (const sr of [44100, 48000, 96000]) {
  test(`3341 case 1 and 2: steady tones give M, S, I (${sr} Hz)`, () => {
    for (const lvl of [-23, -33]) {
      const m = measure(sr, stereo(tones(sr, [[20, lvl]])));
      near(m.momentary(), lvl);
      near(m.shortTerm(), lvl);
      near(m.integrated(), lvl);
    }
  });
  test(`3341 cases 3-5: gating (${sr} Hz)`, () => {
    const c3 = tones(sr, [
      [10, -36],
      [60, -23],
      [10, -36],
    ]);
    const c4 = tones(sr, [
      [10, -72],
      [10, -36],
      [60, -23],
      [10, -36],
      [10, -72],
    ]);
    const c5 = tones(sr, [
      [20, -26],
      [20.1, -20],
      [20, -26],
    ]);
    for (const x of [c3, c4, c5]) near(measure(sr, stereo(x)).integrated(), -23);
  });
}

test('3341 case 6: 5.0 channels with surround weights', () => {
  const sr = 48000;
  const lr = tones(sr, [[20, -28]]);
  const c = tones(sr, [[20, -24]]);
  const s = tones(sr, [[20, -30]]);
  near(measure(sr, [lr, lr, c, s, s]).integrated(), -23);
});

test('3341 case 9: short-term constant after 3 s', () => {
  const sr = 48000;
  /** @type {[number, number][]} */
  const segs = [];
  for (let i = 0; i < 5; i++) segs.push([1.34, -20], [1.66, -30]);
  const m = measure(sr, stereo(tones(sr, segs)));
  const st = m.shortTerms();
  assert.ok(st.length > 100);
  for (const e of st) near(-0.691 + 10 * Math.log10(e), -23);
});

test('3341 case 10: max short-term of each segment', () => {
  const sr = 48000;
  for (let i = 0; i < 20; i++) {
    const m = measure(
      sr,
      stereo(
        tones(sr, [
          [i * 0.15, null],
          [3, -23],
          [1, null],
        ]),
      ),
    );
    near(m.maxShortTerm(), -23);
  }
});

test('3341 case 12: momentary constant after 1 s', () => {
  const sr = 48000;
  /** @type {[number, number][]} */
  const segs = [];
  for (let i = 0; i < 25; i++) segs.push([0.18, -20], [0.22, -30]);
  const m = createLoudnessMeter({ sampleRate: sr, channels: 2 });
  const x = tones(sr, segs);
  const step = sr / 10;
  for (let i = 0; i < x.length; i += step) {
    m.push(stereo(x.subarray(i, i + step)));
    if (i >= sr) near(m.momentary(), -23);
  }
});

test('3341 case 13: max momentary of each segment', () => {
  const sr = 48000;
  for (let i = 0; i < 20; i++) {
    const m = measure(
      sr,
      stereo(
        tones(sr, [
          [i * 0.02, null],
          [0.4, -23],
          [1, null],
        ]),
      ),
    );
    near(m.maxMomentary(), -23);
  }
});

test('3342 loudness range cases 1-4', () => {
  const sr = 48000;
  /** @type {[[number, number][], number][]} */
  const cases = [
    [
      [
        [20, -20],
        [20, -30],
      ],
      10,
    ],
    [
      [
        [20, -20],
        [20, -15],
      ],
      5,
    ],
    [
      [
        [20, -40],
        [20, -20],
      ],
      20,
    ],
    [
      [
        [20, -50],
        [20, -35],
        [20, -20],
        [20, -35],
        [20, -50],
      ],
      15,
    ],
  ];
  for (const [segs, want] of cases) near(measure(sr, stereo(tones(sr, segs))).range(), want, 1);
});

test('silence measures -Infinity, not NaN', () => {
  const m = measure(48000, stereo(new Float32Array(48000 * 2)));
  assert.equal(m.integrated(), -Infinity);
  assert.equal(m.momentary(), -Infinity);
  assert.equal(m.range(), 0);
});

test('album loudness gates over all blocks together', () => {
  const sr = 48000;
  const a = measure(sr, stereo(tones(sr, [[10, -20]])));
  const b = measure(sr, stereo(tones(sr, [[30, -26]])));
  const both = measure(
    sr,
    stereo(
      tones(sr, [
        [10, -20],
        [30, -26],
      ]),
    ),
  );
  near(albumLoudness([a.blocks(), b.blocks()]), both.integrated(), 0.05);
});

test('reset starts a fresh measurement', () => {
  const sr = 48000;
  const m = measure(sr, stereo(tones(sr, [[5, -10]])));
  m.reset();
  m.push(stereo(tones(sr, [[5, -30]])));
  near(m.integrated(), -30);
});
