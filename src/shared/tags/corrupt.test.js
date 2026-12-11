import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTags, memorySource } from './index.js';
import { flac, mp3, id3v2, txt, apev2 } from './testkit.js';
import { ogg, mp4, wav, aiff, wavpack, monkeys } from './testkit-more.js';

/* deterministic pseudo-random so a failure reproduces */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

test('corrupt files never throw or hang: readTags returns a result or null', async () => {
  const bases = [
    mp3({ id3: id3v2([['TIT2', txt('t')], ['TPE1', txt('a')]]), tail: apev2({ Title: 'x' }) }),
    flac({ comments: { TITLE: 't', ARTIST: 'a' } }),
    ogg({ comments: { TITLE: 't' } }),
    mp4({ items: { '©nam': 't' }, track: [1, 2] }),
    wav({ info: { INAM: 't' } }),
    aiff({ id3: id3v2([['TIT2', txt('t')]]) }),
    wavpack({ tail: apev2({ Title: 't' }) }),
    monkeys({ tail: apev2({ Title: 't' }) }),
  ];
  const r = rng(42);
  for (const base of bases) {
    for (let i = 0; i < 300; i++) {
      const b = base.slice(0, i % 7 === 0 ? Math.floor(r() * base.length) : base.length);
      for (let k = 0, n = 1 + Math.floor(r() * 8); k < n && b.length; k++) b[Math.floor(r() * Math.min(b.length, 400))] = Math.floor(r() * 256);
      const out = await readTags(memorySource(b), { pictures: true });
      assert.ok(out === null || typeof out.tech.duration === 'number');
    }
  }
});

test('WAV with data size 0 (unfinished recording): duration to end of file, one read', async () => {
  const b = wav({ seconds: 1 });
  const at = b.indexOf(0x64, 36); /* 'd' of the data chunk */
  b.set([0, 0, 0, 0], at + 4);
  const out = await readTags(memorySource(b));
  assert.ok(Math.abs((out?.tech.duration || 0) - 1) < 0.01, String(out?.tech.duration));
});
