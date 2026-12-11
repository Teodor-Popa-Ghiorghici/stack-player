import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { decodePng, encodePng } from './png.mjs';
import { diffImages } from './diff.mjs';

/** @param {number} w @param {number} h @param {(x: number, y: number) => number[]} f */
function img(w, h, f) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(f(x, y), (y * w + x) * 4);
  return { width: w, height: h, data };
}

test('PNG round trip keeps every pixel', () => {
  const a = img(7, 5, (x, y) => [x * 30, y * 50, (x * y) % 256, 200]);
  const b = decodePng(encodePng(a));
  assert.equal(b.width, 7);
  assert.equal(b.height, 5);
  assert.deepEqual([...b.data], [...a.data]);
});

test('decodes RGB rows with every filter type', () => {
  const w = 3;
  const rows = [
    [0, 10, 20, 30, 40, 50, 60, 70, 80, 90],
    [1, 1, 2, 3, 1, 1, 1, 1, 1, 1],
    [2, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [3, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    [4, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ];
  const raw = Buffer.from(rows.flat());
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(rows.length, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  /* reuse the encoder's chunk framing by swapping its IHDR and IDAT */
  const base = encodePng(img(1, 1, () => [0, 0, 0, 0]));
  const sig = base.subarray(0, 8);
  /** @param {string} t @param {Buffer} b */
  const ch = (t, b) => {
    const h = Buffer.alloc(8);
    h.writeUInt32BE(b.length, 0);
    h.write(t, 4, 'latin1');
    return Buffer.concat([h, b, Buffer.alloc(4)]);
  };
  const png = Buffer.concat([
    sig,
    ch('IHDR', ihdr),
    ch('IDAT', deflateSync(raw)),
    ch('IEND', Buffer.alloc(0)),
  ]);
  const d = decodePng(png);
  /* row 0 raw; row 1 sub; row 2 up; row 3 average; row 4 paeth (all zero deltas = predictor) */
  assert.deepEqual([...d.data.subarray(0, 4)], [10, 20, 30, 255]);
  assert.deepEqual([...d.data.subarray(12, 16)], [1, 2, 3, 255]);
  assert.deepEqual([...d.data.subarray(16, 20)], [2, 3, 4, 255]);
  assert.deepEqual([...d.data.subarray(24, 28)], [2, 3, 4, 255]);
  assert.deepEqual([...d.data.subarray(36, 44)], [6, 6, 7, 255, 9, 10, 11, 255]);
  assert.deepEqual([...d.data.subarray(48, 56)], [6, 6, 7, 255, 9, 10, 11, 255]);
  assert.throws(() => decodePng(Buffer.from('nope')), /not a PNG/);
});

test('diff passes on noise under tolerance and fails on a real change', () => {
  const a = img(100, 100, () => [100, 100, 100, 255]);
  const noisy = img(100, 100, (x) => [100 + (x % 3), 100, 100, 255]);
  assert.equal(diffImages(a, noisy).pass, true);
  const changed = img(100, 100, (x, y) =>
    x < 10 && y < 10 ? [255, 0, 0, 255] : [100, 100, 100, 255],
  );
  const d = diffImages(a, changed);
  assert.equal(d.changed, 100);
  assert.equal(d.pass, false);
  assert.deepEqual([...d.image.data.subarray(0, 4)], [255, 0, 0, 255]);
  assert.equal(diffImages(a, changed, { threshold: 0.02 }).pass, true);
  const bigger = img(101, 100, () => [100, 100, 100, 255]);
  assert.equal(diffImages(a, bigger).sizeMismatch, true);
  assert.equal(diffImages(a, bigger).pass, false);
});
