import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, listenStart, listenStep, listenEnd, resumeAt, END_SLACK } from './timers.js';

/** @param {Partial<import('./timers.js').Moment>} m @returns {import('./timers.js').Moment} */
const at = (m) => ({ now: 0, pos: 0, dur: 200, id: '1', album: 'A', nextAlbum: 'A', playing: true, ...m });

test('minutes: plays, fades over the last seconds, stops at the time', () => {
  const t = /** @type {const} */ ({ kind: 'minutes', until: 60000 });
  assert.deepEqual(decide(t, at({ now: 40000 }), 10), { act: 'none' });
  assert.deepEqual(decide(t, at({ now: 55000 }), 10), { act: 'fade', gain: 0.5 });
  assert.deepEqual(decide(t, at({ now: 60000 }), 10), { act: 'stop' });
  assert.deepEqual(decide(t, at({ now: 59000 }), 0), { act: 'none' }, 'no fade asked');
});

test('end of album: waits through the album, fades the last track, stops at its end', () => {
  const t = /** @type {const} */ ({ kind: 'album', album: 'A' });
  assert.deepEqual(decide(t, at({ pos: 195 }), 8), { act: 'none' }, 'another track of the album follows');
  assert.deepEqual(decide(t, at({ pos: 150, nextAlbum: 'B' }), 8), { act: 'none' });
  const f = decide(t, at({ pos: 196, nextAlbum: 'B' }), 8);
  assert.equal(f.act, 'fade');
  assert.ok(f.act === 'fade' && f.gain > 0.4 && f.gain < 0.5);
  assert.deepEqual(decide(t, at({ pos: 200 - END_SLACK, nextAlbum: null }), 8), { act: 'stop' });
  assert.deepEqual(decide(t, at({ album: 'B' }), 8), { act: 'stop' }, 'a crossfade already moved to the next album');
});

test('stop after current: at the end of this track, or as soon as another one is on', () => {
  const t = /** @type {const} */ ({ kind: 'track', id: '1' });
  assert.deepEqual(decide(t, at({ pos: 100 }), 8), { act: 'none' });
  assert.deepEqual(decide(t, at({ pos: 199.8 }), 8), { act: 'stop' });
  assert.deepEqual(decide(t, at({ id: '2' }), 8), { act: 'stop' });
});

test('listen: logs once after half the track (or 4 min), seeks do not count', () => {
  let s = listenStart();
  /** @type {any[]} */
  const logs = [];
  const step = (/** @type {number} */ pos, playing = true, id = 'a', dur = 100) => {
    const r = listenStep(s, { id, pos, dur, playing });
    s = r.state;
    if (r.log) logs.push(r.log);
  };
  for (let p = 0; p <= 28; p += 0.5) step(p);
  step(80); /* a seek ahead: not heard */
  for (let p = 80; p <= 99; p += 1) step(p);
  assert.equal(logs.length, 0, '28 + 19 s heard of 100');
  step(100);
  step(101);
  assert.equal(logs.length, 0);
  s = listenStart();
  for (let p = 0; p <= 60; p += 1) step(p);
  assert.deepEqual(logs, [{ id: 'a', ms: 50000 }]);
  step(70, false);
  for (let p = 0; p <= 60; p += 1) step(p);
  assert.equal(logs.length, 2, 'played again from the start (repeat one) counts again');
  for (let p = 0; p <= 241; p += 1) step(p, true, 'long', 3600);
  assert.equal(logs.length, 3, 'four minutes of a long track');
  for (let p = 0; p <= 5; p += 1) step(p, false, 'paused');
  assert.equal(logs.length, 3, 'a paused clock is not listening');
});

test('resume: only from the middle of a long track', () => {
  assert.equal(resumeAt(600, 3600), 600);
  assert.equal(resumeAt(5, 3600), null);
  assert.equal(resumeAt(3590, 3600), null);
  assert.equal(resumeAt(null, 3600), null);
  assert.equal(resumeAt(600, 0), null);
});

test('listen: a short track that ended between two ticks counts', () => {
  let s = listenStep(listenStart(), { id: 'x', pos: 0, dur: 0.6, playing: true }).state;
  s = listenStep(s, { id: 'x', pos: 0.1, dur: 0.6, playing: true }).state;
  assert.deepEqual(listenEnd(s, 0.6).log, { id: 'x', ms: 600 });
  const far = listenStep(listenStep(listenStart(), { id: 'y', pos: 0, dur: 200, playing: true }).state, { id: 'y', pos: 10, dur: 200, playing: true }).state;
  assert.equal(listenEnd(far, 200).log, null, 'skipped with most of it left');
});
