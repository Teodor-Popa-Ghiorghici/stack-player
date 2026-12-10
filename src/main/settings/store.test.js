import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSettingsFile, writeSettingsFile } from './store.js';

test('round trip and missing file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-set-'));
  const f = join(dir, 'sub', 'settings.json');
  assert.deepEqual(readSettingsFile(f), {});
  writeSettingsFile(f, { app: { _v: 1, x: 2 } });
  assert.deepEqual(readSettingsFile(f), { app: { _v: 1, x: 2 } });
});

test('corrupt file is set aside', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-set-'));
  const f = join(dir, 'settings.json');
  writeFileSync(f, '{nope');
  assert.deepEqual(readSettingsFile(f), {});
  assert.ok(readdirSync(dir).some((n) => n.startsWith('settings.json.corrupt-')));
});
