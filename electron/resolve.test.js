import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { resolveRequest } from './resolve.js';

const ROOT = resolve('/tmp/stack-root');
const r = (/** @type {string} */ u) => resolveRequest(u, ROOT);

test('serves src, locales and themes', () => {
  assert.equal(r('stack://app/src/renderer/index.html'), join(ROOT, 'src/renderer/index.html'));
  assert.equal(r('stack://app/locales/en/app.json'), join(ROOT, 'locales/en/app.json'));
  assert.equal(r('stack://app/themes/x.json'), join(ROOT, 'themes/x.json'));
});

test('refuses everything else', () => {
  for (const bad of [
    '',
    'electron/main.js',
    'package.json',
    'node_modules/electron/package.json',
    'src/main/settings/store.js',
    '%2e%2e/etc/passwd',
    'src/%2e%2e/%2e%2e/etc/passwd',
    'src/..%2f..%2fpackage.json',
    '.git/config',
    'docs/roadmap.md',
    'fixtures/library-fake.json',
    'src/%00x',
  ])
    assert.equal(r(`stack://app/${bad}`), null, bad);
  assert.equal(r('stack://evil/src/renderer/index.html'), null);
  assert.equal(r('http://app/src/renderer/index.html'), null);
  assert.equal(r('not a url'), null);
});
