#!/usr/bin/env node
/* Builds the bundled decoder (docs/decisions/009-decode-sidecar.md): downloads the pinned
   FFmpeg source, checks its SHA-256, and runs build.sh into vendor/ffmpeg/<target>/.
   Skips the work when that folder already holds a build of the same source and script.
   usage: node vendor/ffmpeg/fetch.mjs [--target linux-x64|win32-x64] */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const HERE = dirname(fileURLToPath(import.meta.url));
export const VERSION = '7.1.1';
export const SHA256 = '733984395e0dbbe5c046abda2dc49a5544e7e0e1e2366bba849222ae9e3a03b1';
/* the same bytes from two places: upstream, and Ubuntu's archive (reachable from cloud sessions) */
const MIRRORS = [
  `https://ffmpeg.org/releases/ffmpeg-${VERSION}.tar.xz`,
  `http://archive.ubuntu.com/ubuntu/pool/universe/f/ffmpeg/ffmpeg_${VERSION}.orig.tar.xz`,
];

const { values } = parseArgs({ options: { target: { type: 'string' } } });
const target = values.target || `${process.platform}-${process.arch}`;
const out = join(HERE, target);
const exe = join(out, target.startsWith('win32') ? 'ffmpeg.exe' : 'ffmpeg');
const sha = (/** @type {Buffer} */ b) => createHash('sha256').update(b).digest('hex');
const stamp = `${VERSION} ${sha(readFileSync(join(HERE, 'build.sh')))}`;

if (existsSync(exe) && existsSync(join(out, 'STAMP')) && readFileSync(join(out, 'STAMP'), 'utf8') === stamp) {
  console.log(`ffmpeg: ${exe} is current`);
  process.exit(0);
}
if (process.platform === 'win32') {
  /* build.sh needs a POSIX toolchain; CI cross-builds the Windows binary on Linux */
  console.log('ffmpeg: building needs Linux (CI does it); the app falls back to an ffmpeg on PATH');
  process.exit(0);
}
const cache = join(HERE, '.cache');
mkdirSync(cache, { recursive: true });
const tar = join(cache, `ffmpeg-${VERSION}.tar.xz`);
if (!existsSync(tar) || sha(readFileSync(tar)) !== SHA256) {
  let ok = false;
  for (const url of MIRRORS) {
    try {
      execFileSync('curl', ['-fsSL', '--retry', '3', '-o', tar, url], { stdio: 'inherit' });
      if (sha(readFileSync(tar)) === SHA256) {
        ok = true;
        break;
      }
      console.error(`ffmpeg: checksum mismatch from ${url}`);
    } catch (e) {
      console.error(`ffmpeg: ${url} failed`);
    }
  }
  if (!ok) throw new Error('ffmpeg: no mirror gave the pinned source');
}
const src = join(cache, `ffmpeg-${VERSION}`);
rmSync(src, { recursive: true, force: true });
execFileSync('tar', ['xf', tar, '-C', cache]);
execFileSync('bash', [join(HERE, 'build.sh'), src, out, target], { stdio: 'inherit' });
rmSync(src, { recursive: true, force: true });
writeFileSync(join(out, 'STAMP'), stamp);
console.log(`ffmpeg: built ${exe}`);
