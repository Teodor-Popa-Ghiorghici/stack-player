/* Runs the real FFmpeg (vendored build, else PATH); skipped when there is none. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSession } from './session.js';
import { findFfmpeg } from './args.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { bin } = findFfmpeg({ env: process.env, platform: process.platform, arch: process.arch, packaged: false, root, exists: existsSync });
let have = true;
try {
  execFileSync(bin, ['-version'], { stdio: 'ignore' });
} catch {
  have = false;
}

/** 1 s of 16-bit stereo ramp at 44.1 kHz: sample i = (i % 2000) - 1000 */
function wav16() {
  const dir = mkdtempSync(join(tmpdir(), 'stack-dec-'));
  const n = 44100;
  const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(44100, 24); b.writeUInt32LE(44100 * 4, 28);
  b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE((i % 2000) - 1000, 44 + i * 4); b.writeInt16LE(-((i % 2000) - 1000), 46 + i * 4); }
  const p = join(dir, 'ramp.wav');
  writeFileSync(p, b);
  return p;
}

/** @param {Parameters<typeof startSession>[0]} o @param {number} creditEach */
function collect(o, creditEach = 1e9) {
  return new Promise((resolve, reject) => {
    /** @type {Float32Array[]} */
    const parts = [];
    /** @type {any} */
    let format = null;
    const s = startSession(o, {
      format: (f) => { format = f; s.credit(creditEach); },
      pcm: (d) => { parts.push(d); s.credit(d.length / format.channels); },
      end: (frames) => resolve({ format, frames, data: Float32Array.from(parts.flatMap((p) => [...p])) }),
      error: reject,
    });
  });
}

test('16-bit becomes float exactly (x / 32768), all frames, through small credits', { skip: !have }, async () => {
  const r = /** @type {any} */ (await collect({ bin, path: wav16() }, 1000));
  assert.equal(r.format.rate, 44100);
  assert.equal(r.format.channels, 2);
  assert.equal(r.format.info.bits, 16);
  assert.equal(r.frames, 44100);
  for (const i of [0, 1, 999, 1999, 44099]) {
    assert.equal(r.data[i * 2], ((i % 2000) - 1000) / 32768);
    assert.equal(r.data[i * 2 + 1], -((i % 2000) - 1000) / 32768);
  }
});

test('seek starts at the exact frame; a trim limits the length', { skip: !have }, async () => {
  const path = wav16();
  const r = /** @type {any} */ (await collect({ bin, path, start: 0.5, trim: { timescale: 44100, frames: 30000, skip: 0 } }));
  assert.equal(r.frames, 30000 - 22050);
  assert.equal(r.data[0], ((22050 % 2000) - 1000) / 32768);
});

test('a missing file is an error', { skip: !have }, async () => {
  await assert.rejects(collect({ bin, path: join(tmpdir(), 'no-such-file.flac') }));
});

/* B23: closing a decode whose pipe is full must end FFmpeg: it is blocked in a write, where
   SIGTERM never gets through, so a seek or a skip used to leave a process behind each time */
test('close ends an FFmpeg that is blocked on a full pipe', { skip: !have }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-dec-'));
  const n = 44100 * 120;
  const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(44100, 24); b.writeUInt32LE(44100 * 4, 28);
  b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  const file = join(dir, 'long.wav');
  writeFileSync(file, b);
  const s = startSession({ bin, path: file }, { format() {}, pcm() {}, end() {}, error() {} });
  s.credit(1000);
  await new Promise((r) => setTimeout(r, 700));
  const pid = /** @type {number} */ (s.pid());
  assert.doesNotThrow(() => process.kill(pid, 0), 'FFmpeg is running, held back by the full pipe');
  s.close();
  /** @param {number} ms */
  const gone = async (ms) => {
    for (let t = 0; t < ms; t += 50) {
      try {
        process.kill(pid, 0);
      } catch {
        return true;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  };
  assert.ok(await gone(2000), 'FFmpeg exited after close');
});
