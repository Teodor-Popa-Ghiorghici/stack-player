import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInfo, errorLines } from './info.js';

const FLAC = `Input #0, flac, from 'x.flac':
  Duration: 00:00:10.01, start: 0.000000, bitrate: 247 kb/s
  Stream #0:0: Audio: flac, 44100 Hz, stereo, s16
Stream mapping:
Output #0, wav, to 'pipe:':
  Stream #0:0: Audio: pcm_f32le ([3][0][0][0] / 0x0003), 44100 Hz, stereo, flt, 2822 kb/s`;

const WAV24 = `Input #0, wav, from 'y.wav':
  Duration: 00:04:00.50, bitrate: 4608 kb/s
  Stream #0:0: Audio: pcm_s24le ([1][0][0][0] / 0x0001), 96000 Hz, stereo, s32 (24 bit), 4608 kb/s`;

const M4A = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'z.m4a':
  Duration: 01:02:03.25, start: 0.000000, bitrate: 256 kb/s
  Stream #0:0[0x1](und): Video: mjpeg (Baseline), yuvj420p, 600x600
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, 5.1, fltp, 253 kb/s (default)`;

test('reads codec, rate, channels, depth and duration of the input only', () => {
  assert.deepEqual(parseInfo(FLAC), {
    codec: 'flac', rate: 44100, channels: 2, layout: 'stereo', sampleFormat: 's16', bits: 16, lossless: true, duration: 10.01,
  });
  const w = parseInfo(WAV24);
  assert.equal(w?.bits, 24);
  assert.equal(w?.codec, 'pcm_s24le');
  assert.equal(w?.duration, 240.5);
});

test('lossy has no bit depth; the cover-art video stream is skipped', () => {
  const m = parseInfo(M4A);
  assert.equal(m?.codec, 'aac');
  assert.equal(m?.channels, 6);
  assert.equal(m?.bits, null);
  assert.equal(m?.lossless, false);
  assert.equal(m?.duration, 3723.25);
});

test('null until the stream line arrives; error lines are picked out', () => {
  assert.equal(parseInfo('Input #0, flac, from'), null);
  assert.equal(errorLines('ok\nx.wav: No such file or directory\n'), 'x.wav: No such file or directory');
});

test('a layout with a suffix still counts its channels', () => {
  const i = parseInfo('Input #0, flac, from \'x\':\n  Stream #0:0: Audio: flac, 48000 Hz, 5.1(side), s32 (24 bit)\n');
  assert.equal(i?.channels, 6);
});
