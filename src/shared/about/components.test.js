import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPONENTS, FFMPEG, componentRows, parseUserAgent } from './components.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('the FFmpeg entry names the version the build actually fetches', () => {
  const fetch = readFileSync(join(ROOT, 'vendor/ffmpeg/fetch.mjs'), 'utf8');
  assert.match(fetch, new RegExp(`VERSION = '${FFMPEG.version.replace(/\./g, '\\.')}'`));
  assert.ok(FFMPEG.source.includes(`ffmpeg-${FFMPEG.version}.tar.xz`));
  assert.ok(existsSync(join(ROOT, FFMPEG.recipe)), 'the build recipe is in the repository');
});

test('every Rust crate we name is in the lockfile at that version', () => {
  const lock = readFileSync(join(ROOT, 'native/stack-out/Cargo.lock'), 'utf8');
  for (const c of COMPONENTS.filter((x) => x.where.endsWith('Cargo.lock'))) {
    const crate = c.name.split(' ')[0];
    assert.match(lock, new RegExp(`name = "${crate}"\\r?\\nversion = "${c.version}[.\\d]*"`), crate);
  }
});

test('paths in the tree exist; the ones beside the app are packaged', () => {
  for (const c of COMPONENTS) {
    if (c.where.startsWith('src/') || c.where.startsWith('native/')) assert.ok(existsSync(join(ROOT, c.where)), c.where);
  }
  const builder = readFileSync(join(ROOT, 'electron-builder.yml'), 'utf8');
  assert.match(builder, /COPYING\.LGPLv2\.1/, 'the LGPL text ships beside the decoder');
});

test('ids are unique and every component has a licence', () => {
  assert.equal(new Set(COMPONENTS.map((c) => c.id)).size, COMPONENTS.length);
  for (const c of COMPONENTS) assert.ok(c.licence && c.where, c.id);
});

test('versions come from the user agent', () => {
  const ua = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) The Stack/0.1.0 Chrome/142.0.7444.59 Electron/44.12.2 Safari/537.36';
  assert.deepEqual(parseUserAgent(ua), { electron: '44.12.2', chromium: '142.0.7444.59' });
  const rows = componentRows({ userAgent: ua });
  assert.equal(rows.find((r) => r.id === 'electron')?.shown, '44.12.2');
  assert.equal(rows.find((r) => r.id === 'ffmpeg')?.shown, FFMPEG.version);
  assert.deepEqual(parseUserAgent(''), { electron: '', chromium: '' });
});
