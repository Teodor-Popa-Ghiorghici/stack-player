/* The Flatpak files stay in step with electron-builder.yml (they are not built in CI). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (/** @type {string} */ p) => readFileSync(join(ROOT, p), 'utf8');
const builder = read('electron-builder.yml');
const manifest = read('build/flatpak/com.thestack.player.yml');
const desktop = read('build/flatpak/com.thestack.player.desktop');

test('app id and command match the frozen identity and the Linux executable', () => {
  const id = /^appId: (\S+)/m.exec(builder)?.[1];
  assert.equal(id, 'com.thestack.player');
  assert.match(manifest, new RegExp(`^app-id: ${id}$`, 'm'));
  assert.match(manifest, new RegExp(`^command: ${/executableName: (\S+)/.exec(builder)?.[1]}$`, 'm'));
  assert.match(read('build/flatpak/com.thestack.player.metainfo.xml'), new RegExp(`<id>${id}</id>`));
});

test('the desktop file lists every MIME type the installers register', () => {
  const have = /^MimeType=(.*)$/m.exec(desktop)?.[1].split(';').filter(Boolean) || [];
  const want = [...builder.matchAll(/mimeType: (\S+)/g)].map((m) => m[1]);
  for (const m of want) assert.ok(have.includes(m), `${m} is missing from the Flatpak desktop file`);
  assert.match(desktop, /^Exec=the-stack %U$/m);
});

test('no network and no wildcard device access in the sandbox', () => {
  assert.doesNotMatch(manifest, /^\s*- --share=network/m);
  assert.doesNotMatch(manifest, /^\s*- --device=all/m);
  assert.doesNotMatch(manifest, /^\s*- --filesystem=(host|home)(:|$)/m);
});

test('every file the build commands install is a listed source', () => {
  for (const f of ['the-stack.sh', 'com.thestack.player.desktop', 'com.thestack.player.metainfo.xml', 'icon.png', 'the-stack-mime.xml'])
    assert.match(manifest, new RegExp(`path: (\\.\\./(linux/)?)?${f.replace(/\./g, '\\.')}`), f);
});
