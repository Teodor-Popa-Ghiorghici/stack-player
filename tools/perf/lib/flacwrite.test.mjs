import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFlac16, crc8, crc16 } from './flacwrite.mjs';
import { findFfmpeg } from '../../../src/main/decode/args.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { bin } = findFfmpeg({ env: process.env, platform: process.platform, arch: process.arch, packaged: false, root, exists: existsSync });
let have = true;
try {
  execFileSync(bin, ['-version'], { stdio: 'ignore' });
} catch {
  have = false;
}

test('the CRCs are the FLAC ones (check values of the standard CRC-8 and CRC-16/UMTS)', () => {
  const s = new TextEncoder().encode('123456789');
  assert.equal(crc8(s), 0xf4);
  assert.equal(crc16(s), 0xfee8);
});

test('a verbatim FLAC decodes to the samples that were written', { skip: !have }, () => {
  const n = 4096 * 3 - 100;
  const l = new Int16Array(n).map((_, i) => Math.round(8000 * Math.sin(i / 20)));
  const r = new Int16Array(n).map((_, i) => ((i * 37) % 2000) - 1000);
  const dir = mkdtempSync(join(tmpdir(), 'stack-flacw-'));
  const file = join(dir, 'v.flac');
  writeFileSync(file, writeFlac16([l, r]));
  const pcm = execFileSync(bin, ['-v', 'error', '-i', file, '-f', 's16le', '-'], { maxBuffer: 1 << 26 });
  const got = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2));
  assert.equal(got.length, 4096 * 3 * 2, 'whole blocks, padded with silence');
  for (const i of [0, 1, 500, n - 1]) {
    assert.equal(got[i * 2], l[i]);
    assert.equal(got[i * 2 + 1], r[i]);
  }
});
