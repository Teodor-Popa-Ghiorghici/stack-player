import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWavHead } from './wavhead.js';

/** @param {{format?: number, ext?: boolean, list?: boolean}} o */
function head(o = {}) {
  const parts = [];
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0);
  riff.writeUInt32LE(0xffffffff, 4);
  riff.write('WAVE', 8);
  parts.push(riff);
  const fsize = o.ext ? 40 : 16;
  const f = Buffer.alloc(8 + fsize);
  f.write('fmt ', 0);
  f.writeUInt32LE(fsize, 4);
  f.writeUInt16LE(o.ext ? 0xfffe : (o.format ?? 3), 8);
  f.writeUInt16LE(2, 10);
  f.writeUInt32LE(96000, 12);
  f.writeUInt16LE(32, 22);
  if (o.ext) f.writeUInt16LE(o.format ?? 3, 32);
  parts.push(f);
  if (o.list) {
    const l = Buffer.alloc(8 + 5 + 1);
    l.write('LIST', 0);
    l.writeUInt32LE(5, 4);
    parts.push(l);
  }
  const d = Buffer.alloc(8);
  d.write('data', 0);
  d.writeUInt32LE(0xffffffff, 4);
  parts.push(d, Buffer.from([1, 2, 3, 4]));
  return Buffer.concat(parts);
}

test('reads format and data offset, skipping odd-sized chunks', () => {
  const b = head({ list: true });
  const h = parseWavHead(b);
  assert.deepEqual(h, { channels: 2, rate: 96000, bits: 32, float: true, dataAt: b.length - 4 });
});

test('extensible float is float; PCM is not', () => {
  assert.equal(parseWavHead(head({ ext: true }))?.float, true);
  assert.equal(parseWavHead(head({ format: 1 }))?.float, false);
});

test('asks for more bytes until the data chunk, rejects non-WAV', () => {
  const b = head();
  for (const n of [0, 11, 20, b.length - 8]) assert.equal(parseWavHead(b.subarray(0, n)), null);
  assert.throws(() => parseWavHead(Buffer.from('OggS0000000000000000')));
});
