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

/* runs the real FFmpeg (vendored build, else PATH); skipped when there is none */
const skip = spawnSync(bin, ['-version']).status !== 0 && 'no FFmpeg';

/** 1 kHz sine on both channels; Tech 3341: -23 dBFS reads -23 LUFS. @param {number} dbfs @param {number} rate */
function sine(dbfs, rate, seconds = 6) {
  const a = Math.pow(10, dbfs / 20);
  const ch = new Float32Array(rate * seconds).map((_, i) => a * Math.sin((2 * Math.PI * 1000 * i) / rate));
  return encodeWav({ sampleRate: rate, channels: [ch, ch.slice()] }, 'f32');
}

test('the background scan measures untagged tracks and stores ReplayGain from it', { skip }, async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'stack-r128-'));
  const music = join(base, 'Music');
  mkdirSync(music);
  writeFileSync(join(music, 'quiet.wav'), sine(-28, 44100));
  writeFileSync(join(music, 'loud.wav'), sine(-12, 48000));
  /** @type {any[]} */
  const events = [];
  const lib = createLibraryService({ dir: join(base, 'data'), ffmpeg: bin, emit: (e, d) => events.push([e, d]) });
  try {
    lib.addRoot(music);
    await lib.scan();
    assert.equal(lib.r128Status().pending, 2);
    const t0 = performance.now();
    const r = await lib.r128Scan();
    t.diagnostic(`2 x 6 s measured in ${Math.round(performance.now() - t0)} ms`);
    assert.deepEqual(r, { done: 2, total: 2 });
    assert.equal(lib.r128Status().pending, 0);
    const byTitle = Object.fromEntries(lib.tracks({ limit: 10 }).items.map((x) => [x.path.split('/').pop(), x]));
    /* -18 LUFS reference: -28 dBFS needs +10, -12 dBFS needs -6 */
    assert.ok(Math.abs(byTitle['quiet.wav'].gain.trackGain - 10) < 0.1, JSON.stringify(byTitle['quiet.wav'].gain));
    assert.ok(Math.abs(byTitle['loud.wav'].gain.trackGain + 6) < 0.1, JSON.stringify(byTitle['loud.wav'].gain));
    assert.ok(Math.abs(byTitle['loud.wav'].gain.trackPeak - Math.pow(10, -12 / 20)) < 0.001);
    assert.ok(events.some(([e, d]) => e === 'loudness' && d.phase === 'done'));
    /* a second scan finds nothing to do; a changed file is measured again */
    assert.deepEqual(await lib.r128Scan(), { done: 0, total: 0 });
    writeFileSync(join(music, 'quiet.wav'), sine(-18, 44100, 5));
    await lib.scan();
    assert.equal(lib.r128Status().pending, 1);
    await lib.r128Scan();
    const q = lib.tracks({ limit: 10 }).items.find((x) => x.path.endsWith('quiet.wav'));
    assert.ok(Math.abs(/** @type {any} */ (q).gain.trackGain) < 0.1);
  } finally {
    await lib.close();
    rmSync(base, { recursive: true, force: true });
  }
});
