import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { parseArgs } from './args.js';

const cwd = resolve('/tmp/here');
const root = resolve('/opt/app');

test('relative paths resolve against cwd; switches are dropped', () => {
  const r = parseArgs(['exe', '--no-sandbox', '--inspect=0', 'a.flac', join(root, 'x.mp3')], {
    cwd,
  });
  assert.deepEqual(r, { paths: [join(cwd, 'a.flac'), join(root, 'x.mp3')], mode: 'default' });
});

test('--enqueue and --play set the mode', () => {
  assert.equal(parseArgs(['exe', '--enqueue', 'a.mp3'], { cwd }).mode, 'enqueue');
  assert.equal(parseArgs(['exe', 'a.mp3', '--play'], { cwd }).mode, 'play');
});

test('the unpackaged app folder is not a path to open', () => {
  const r = parseArgs(['electron', root, 'song.wav'], { cwd, appRoot: root });
  assert.deepEqual(r.paths, [join(cwd, 'song.wav')]);
  const dot = parseArgs(['electron', '.', 'song.wav'], { cwd: root, appRoot: root });
  assert.deepEqual(dot.paths, [join(root, 'song.wav')]);
});

test('file URIs and duplicates', () => {
  const p = resolve('/music/a b.flac');
  const r = parseArgs(['exe', 'file:///music/a%20b.flac', p], { cwd });
  if (process.platform !== 'win32') assert.deepEqual(r.paths, [p]);
  assert.deepEqual(parseArgs(['exe'], { cwd }), { paths: [], mode: 'default' });
});
