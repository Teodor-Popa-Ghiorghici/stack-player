import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownFormat, attempts, feedArgs, findStackOut, sidecarArgs } from './pcm.js';

/** @param {Partial<import('../decode/info.js').SourceInfo>} o */
const info = (o) => ({ codec: 'flac', rate: 96000, channels: 2, layout: 'stereo', sampleFormat: 's32', bits: 24, lossless: true, duration: 3, ...o });

test('the file decides the format: 24-bit packed, 16-bit, float, lossy', () => {
  assert.deepEqual(ownFormat(info({})), { rate: 96000, channels: 2, bits: 24, container: 3, float: false });
  assert.deepEqual(ownFormat(info({ rate: 44100, bits: 16, sampleFormat: 's16' })), { rate: 44100, channels: 2, bits: 16, container: 2, float: false });
  assert.equal(ownFormat(info({ codec: 'pcm_f32le', sampleFormat: 'flt', bits: 32 })).float, true);
  assert.deepEqual(ownFormat(info({ codec: 'mp3', lossless: false, bits: null, sampleFormat: 'fltp', rate: 44100 })), { rate: 44100, channels: 2, bits: 32, container: 4, float: false });
});

test('bit-perfect offers only lossless choices for a lossless file', () => {
  const a = attempts(info({}), 'bitperfect');
  assert.equal(a.length, 2);
  assert.deepEqual(a.map((x) => [x.fmt.container, x.pad, x.convert.length]), [[3, false, 0], [4, true, 0]]);
});

test('exclusive falls back to common rates, names each conversion, folds to stereo', () => {
  const a = attempts(info({ channels: 6, layout: '5.1' }), 'exclusive');
  assert.deepEqual(a[0].convert, []);
  assert.ok(a.slice(2).every((x) => x.fmt.channels === 2 && x.convert.includes('channels')));
  const r48 = a.find((x) => x.fmt.rate === 48000 && x.fmt.container === 2);
  assert.deepEqual(r48?.convert, ['rate', 'depth', 'channels']);
  /* no duplicate formats */
  const keys = a.map((x) => JSON.stringify(x.fmt));
  assert.equal(new Set(keys).size, keys.length);
});

test('a lossy file may be converted even in bit-perfect mode', () => {
  const a = attempts(info({ codec: 'mp3', lossless: false, bits: null, rate: 44100 }), 'bitperfect');
  assert.ok(a.length > 1);
  assert.equal(a[0].fmt.container, 4);
});

test('feed args: raw PCM, no filter unless converting', () => {
  const own = ownFormat(info({}));
  const a = feedArgs({ path: 'x.flac', fmt: own, own, start: 1.5 });
  assert.deepEqual(a.slice(-9), ['x.flac', '-map', '0:a:0', '-vn', '-c:a', 'pcm_s24le', '-f', 's24le', '-']);
  assert.ok(a.includes('-ss') && !a.includes('-af') && !a.includes('-ar'));
  const b = feedArgs({ path: 'x.flac', fmt: { ...own, rate: 48000, channels: 2, container: 2, bits: 16 }, own: { ...own, channels: 6 } });
  assert.deepEqual(b.slice(b.indexOf('-ac'), b.indexOf('-ac') + 4), ['-ac', '2', '-ar', '48000']);
});

test('the sidecar binary: env, packaged, cargo build, else none', () => {
  const base = { env: {}, platform: 'linux', packaged: false, root: '/r', resourcesPath: '/res' };
  assert.equal(findStackOut({ ...base, env: { STACK_OUT: '/x' }, exists: () => false })?.from, 'env');
  assert.equal(findStackOut({ ...base, packaged: true, exists: (p) => p.replace(/\\/g, '/').includes('/res/bin/stack-out') })?.from, 'packaged');
  assert.equal(findStackOut({ ...base, exists: (p) => p.replace(/\\/g, '/').endsWith('release/stack-out') })?.from, 'cargo');
  assert.equal(findStackOut({ ...base, exists: () => false }), null);
  assert.equal(findStackOut({ ...base, platform: 'win32', exists: (p) => p.endsWith('stack-out.exe') })?.bin.endsWith('.exe'), true);
  assert.deepEqual(sidecarArgs({ device: '', paced: true }), ['--device', 'default', '--paced']);
});
