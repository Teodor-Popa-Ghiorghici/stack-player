import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluate,
  renderTable,
  firstSoundMs,
  longestGapMs,
  frameStats,
  median,
  wavChannel0,
  BUDGETS,
  limitOf,
} from './budgets.mjs';

test('budget table: pass, miss and not measured', () => {
  const rows = evaluate({
    coldStart: { value: 812 },
    idleCpu: { value: 2.5 },
    scrollFps: { value: 60 },
    search: { value: null, note: 'no search command yet (B05/B10)' },
  });
  assert.equal(rows.length, BUDGETS.length);
  const by = Object.fromEntries(rows.map((r) => [r.id, r.status]));
  assert.deepEqual(by, {
    coldStart: 'pass',
    playToAudio: 'n/a',
    nextGap: 'n/a',
    seekToAudio: 'n/a',
    search: 'n/a',
    scrollFps: 'pass',
    importTime: 'n/a',
    idleCpu: 'miss',
    playCpu: 'n/a',
    memory: 'n/a',
  });
  const t = renderTable(rows);
  assert.match(t, /\| Cold start to ready \| 812 ms \| <= 1000 ms \| > 1200 ms \| pass \|/);
  assert.match(t, /\| Idle CPU \(paused, worst screen\) \| 2.5 % \| <= 1 % \| > 1.2 % \| miss \|/);
  assert.match(t, /\| n\/a \| no search command yet/);
});

test('audio maths: first sound and gaps', () => {
  const s = new Float32Array(1000);
  for (let i = 100; i < 1000; i++) s[i] = i >= 500 && i < 600 ? 0 : 0.5;
  assert.equal(firstSoundMs(s, 1000), 100);
  assert.equal(longestGapMs(s, 1000), 100);
  assert.equal(firstSoundMs(new Float32Array(10), 1000), null);
  assert.equal(longestGapMs(new Float32Array(10), 1000), null);
});

test('frames and medians', () => {
  const f = frameStats([...Array(19).fill(16.7), 40]);
  assert.ok(f && f.p95 === 40 && Math.round(f.fps) === 25);
  assert.equal(frameStats([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([]), null);
});

test('reads float and 16-bit WAV channel 0', () => {
  /** @param {number} fmt @param {number} bits @param {number[]} vals */
  const wav = (fmt, bits, vals) => {
    const ch = 2;
    const bytes = (bits / 8) * ch * vals.length;
    const b = new DataView(new ArrayBuffer(44 + bytes));
    const w = (/** @type {number} */ o, /** @type {string} */ s) =>
      [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF');
    b.setUint32(4, 36 + bytes, true);
    w(8, 'WAVE');
    w(12, 'fmt ');
    b.setUint32(16, 16, true);
    b.setUint16(20, fmt, true);
    b.setUint16(22, ch, true);
    b.setUint32(24, 48000, true);
    b.setUint16(34, bits, true);
    w(36, 'data');
    b.setUint32(40, bytes, true);
    vals.forEach((v, i) => {
      const p = 44 + i * (bits / 8) * ch;
      if (fmt === 3) b.setFloat32(p, v, true);
      else b.setInt16(p, Math.round(v * 32768), true);
    });
    return new Uint8Array(b.buffer);
  };
  const f = wavChannel0(wav(3, 32, [0, 0.25, -0.5]));
  assert.equal(f.sampleRate, 48000);
  assert.deepEqual([...f.samples], [0, 0.25, -0.5]);
  assert.deepEqual([...wavChannel0(wav(1, 16, [0, 0.5])).samples], [0, 0.5]);
  assert.throws(() => wavChannel0(new Uint8Array(12)), /data chunk/);
});

test('tolerance: over the budget but inside 20 % is tolerated, past it is a miss', () => {
  const st = (/** @type {string} */ id, /** @type {number} */ value) =>
    evaluate({ [id]: { value } }).find((r) => r.id === id)?.status;
  assert.equal(st('coldStart', 1000), 'pass');
  assert.equal(st('coldStart', 1190), 'tolerated');
  assert.equal(st('coldStart', 1210), 'miss');
  /* higher is better: 58 fps budget, fails below 58 / 1.2 */
  assert.equal(st('scrollFps', 50), 'tolerated');
  assert.equal(st('scrollFps', 47), 'miss');
  assert.equal(limitOf(/** @type {any} */ (BUDGETS.find((b) => b.id === 'memory'))), 504);
});
