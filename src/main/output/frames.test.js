import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frame, formatFrame, lineReader, sameFormat } from './frames.js';

test('a frame is kind, length LE, payload', () => {
  const b = frame('D', new Uint8Array([1, 2, 3]));
  assert.deepEqual([...b], [0x44, 3, 0, 0, 0, 1, 2, 3]);
  assert.deepEqual([...frame('X')], [0x58, 0, 0, 0, 0]);
});

test('the format frame matches the sidecar parser layout', () => {
  const b = formatFrame({ rate: 96000, channels: 2, bits: 24, container: 3, float: false });
  assert.equal(b.toString('ascii', 0, 1), 'F');
  assert.equal(b.readUInt32LE(1), 11);
  assert.equal(b.readUInt32LE(5), 96000);
  assert.equal(b.readUInt16LE(9), 2);
  assert.equal(b.readUInt16LE(11), 24);
  assert.equal(b.readUInt16LE(13), 3);
  assert.equal(b[15], 0);
});

test('lines split across chunks, noise is kept apart', () => {
  /** @type {any[]} */
  const got = [];
  const read = lineReader((e) => got.push(e));
  read('{"ev":"open","rate":4');
  read('4100}\nALSA lib says hi\n{"ev":"pos","frames":10}\n{"ev"');
  assert.deepEqual(got, [{ ev: 'open', rate: 44100 }, { ev: 'noise', text: 'ALSA lib says hi' }, { ev: 'pos', frames: 10 }]);
});

test('sameFormat compares every field', () => {
  const a = { rate: 44100, channels: 2, bits: 16, container: 2, float: false };
  assert.ok(sameFormat(a, { ...a }));
  assert.ok(!sameFormat(a, { ...a, bits: 24, container: 3 }));
  assert.ok(!sameFormat(a, null));
});
