import { test } from 'node:test';
import assert from 'node:assert/strict';
import { folderOf, nameOf, extOf, isUnder, folderChain, toSlash } from './paths.js';

test('paths work the same for Windows and POSIX', () => {
  assert.equal(toSlash('C:\\Music\\A\\b.flac'), 'C:/Music/A/b.flac');
  assert.equal(folderOf('C:\\Music\\A\\b.flac'), 'C:/Music/A');
  assert.equal(nameOf('/m/a/b.FLAC'), 'b.FLAC');
  assert.equal(extOf('/m/a/b.FLAC'), 'flac');
  assert.ok(isUnder('c:/music/a/b.flac', 'C:/Music'));
  assert.ok(!isUnder('/music2/x', '/music'));
  assert.deepEqual(folderChain('/m/a/b', '/m'), ['/m', '/m/a', '/m/a/b']);
});
