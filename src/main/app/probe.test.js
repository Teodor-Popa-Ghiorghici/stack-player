import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probeBuffer } from './probe.js';
import { makeWav } from './wav-fixture.js';

test('WAV header gives duration and format', () => {
  const p = probeBuffer(makeWav({ seconds: 1.5, sampleRate: 8000 }));
  assert.deepEqual(p, { codec: 'wav', channels: 1, sampleRate: 8000, bitDepth: 16, duration: 1.5 });
});

test('FLAC STREAMINFO gives duration and format', () => {
  const b = Buffer.alloc(42);
  b.write('fLaC', 0, 'latin1');
  const s = 8;
  const rate = 44100;
  const total = rate * 3;
  b[s + 10] = rate >> 12;
  b[s + 11] = (rate >> 4) & 0xff;
  b[s + 12] = ((rate & 0xf) << 4) | (1 << 1) | 0; /* 2 channels, bps high bit 0 */
  b[s + 13] = (15 << 4) | 0; /* 16 bits */
  b.writeUInt32BE(total, s + 14);
  assert.deepEqual(probeBuffer(b), {
    codec: 'flac',
    sampleRate: 44100,
    channels: 2,
    bitDepth: 16,
    duration: 3,
  });
});

test('unknown data gives nothing', () => {
  assert.deepEqual(probeBuffer(Buffer.from('ID3 something')), {});
});
