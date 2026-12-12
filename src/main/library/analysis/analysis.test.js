import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createLibraryService } from '../service.js';
import { findFfmpeg } from '../../decode/args.js';
import { encodeWav } from '../../../../tools/listen/lib/wav.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const { bin } = findFfmpeg({ env: process.env, platform: process.platform, arch: process.arch, packaged: false, root, exists: existsSync });
const skip = spawnSync(bin, ['-version']).status !== 0 && 'no FFmpeg';

/** @param {number} dbfs @param {number} rate @param {number} seconds */
function sine(dbfs, rate, seconds) {
  const a = Math.pow(10, dbfs / 20);
  const ch = new Float32Array(rate * seconds).map((_, i) => a * Math.sin((2 * Math.PI * 1000 * i) / rate));
  return encodeWav({ sampleRate: rate, channels: [ch, ch.slice()] }, 'f32');
}

test('analysis: DR, loudness and true peak of a sine album; cached second time', { skip }, async () => {
  const base = mkdtempSync(join(tmpdir(), 'stack-an-'));
  const music = join(base, 'Music', 'Tones');
  mkdirSync(music, { recursive: true });
  writeFileSync(join(music, '01 a.wav'), sine(-23, 44100, 12));
  writeFileSync(join(music, '02 b.wav'), sine(-10, 48000, 9));
  const lib = createLibraryService({ dir: join(base, 'data'), ffmpeg: bin, workers: 1 });
  try {
    lib.addRoot(join(base, 'Music'));
    await lib.scan();
    const album = lib.albums({ limit: 5 }).items[0];
    const t0 = Date.now();
    const r = await lib.anAlbum(album.id);
    const first = Date.now() - t0;
    assert.equal(r.tracks.length, 2);
    const a = /** @type {any} */ (r.tracks.find((x) => x.a?.rate === 44100)?.a);
    assert.ok(Math.abs(a.lufs + 23) < 0.2, `lufs ${a.lufs}`);
    assert.ok(Math.abs(a.dr) < 0.2, `dr ${a.dr}`);
    assert.ok(Math.abs(a.truePeakDb + 23) < 0.2, `tp ${a.truePeakDb}`);
    assert.equal(r.dr, 0);
    assert.equal(r.tracks[0].a?.transcoded, false);
    const t1 = Date.now();
    await lib.anAlbum(album.id);
    assert.ok(Date.now() - t1 < Math.max(50, first / 2), 'cached');
  } finally {
    await lib.close();
    rmSync(base, { recursive: true, force: true });
  }
});
