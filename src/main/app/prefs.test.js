import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readShellPrefs, cleanPrefs } from './prefs.js';

test('defaults when there is no file', () => {
  assert.deepEqual(readShellPrefs(join(tmpdir(), 'no-such-dir-x', 'settings.json')), {
    frame: 'native',
    mediaKeys: 'os',
    openWhileRunning: 'enqueue',
    closeToTray: false,
  });
});

test('reads a B00 (v1) file and validates values', () => {
  const f = join(mkdtempSync(join(tmpdir(), 'stack-prefs-')), 'settings.json');
  writeFileSync(
    f,
    JSON.stringify({ app: { _v: 1, lang: 'ro', frame: 'frameless', closeToTray: true } }),
  );
  assert.deepEqual(readShellPrefs(f), {
    frame: 'frameless',
    mediaKeys: 'os',
    openWhileRunning: 'enqueue',
    closeToTray: true,
  });
  assert.equal(cleanPrefs({ frame: 'weird', mediaKeys: 'global' }).frame, 'native');
  assert.equal(cleanPrefs({ mediaKeys: 'global' }).mediaKeys, 'global');
});
