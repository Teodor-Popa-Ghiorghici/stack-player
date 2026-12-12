import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { decodeArgs, findFfmpeg } from './args.js';

test('decode args: seek before the input, resample only when asked', () => {
  const a = decodeArgs({ path: '/m/a.flac' });
  assert.ok(!a.includes('-ss'));
  assert.equal(a[a.indexOf('-af') + 1], 'aformat=channel_layouts=mono|stereo');
  const b = decodeArgs({ path: '/m/a.flac', start: 12.5, rate: 48000 });
  assert.ok(b.indexOf('-ss') < b.indexOf('-i'));
  assert.equal(b[b.indexOf('-ss') + 1], '12.500000');
  assert.match(b[b.indexOf('-af') + 1], /aresample=48000:/);
  assert.deepEqual(b.slice(-5), ['-f', 'wav', '-c:a', 'pcm_f32le', '-']);
});

test('PCM containers get a short probe, compressed ones keep the default (B23)', () => {
  for (const f of ['/m/a.wav', 'C:\\m\\A.WAV', '/m/a.aiff', '/m/a.AIF']) {
    const a = decodeArgs({ path: f });
    assert.deepEqual(a.slice(a.indexOf('-probesize'), a.indexOf('-probesize') + 4), ['-probesize', '65536', '-analyzeduration', '0']);
    assert.ok(a.indexOf('-probesize') < a.indexOf('-i'));
  }
  for (const f of ['/m/a.flac', '/m/a.m4a', '/m/a.mp3', '/m/a.opus', '/m/wav.mp3']) assert.ok(!decodeArgs({ path: f }).includes('-probesize'), f);
});

test('binary: env, then packaged, then vendor, then PATH', () => {
  const base = { env: {}, platform: 'linux', arch: 'x64', resourcesPath: '/r', packaged: true, root: '/src' };
  assert.deepEqual(findFfmpeg({ ...base, env: { STACK_FFMPEG: '/x/ff' }, exists: () => true }), { bin: '/x/ff', from: 'env' });
  assert.deepEqual(findFfmpeg({ ...base, exists: () => true }), { bin: join('/r', 'ffmpeg', 'ffmpeg'), from: 'packaged' });
  const v = join('/src', 'vendor', 'ffmpeg', 'linux-x64', 'ffmpeg');
  assert.deepEqual(findFfmpeg({ ...base, packaged: false, exists: (p) => p === v }), { bin: v, from: 'vendor' });
  assert.deepEqual(findFfmpeg({ ...base, platform: 'win32', exists: () => false }), { bin: 'ffmpeg.exe', from: 'path' });
});
