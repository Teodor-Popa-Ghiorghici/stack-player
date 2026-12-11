import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeName, rootOf, planMoveTo, planAutosort, reverse } from './moves.js';

test('safeName keeps folder names legal everywhere', () => {
  assert.equal(safeName('Rock/Pop: "live"'), 'Rock Pop live');
  assert.equal(safeName('con'), '_con');
  assert.equal(safeName('J-Pop...'), 'J-Pop');
  assert.equal(safeName('  '), '');
  assert.equal(safeName('Música Ñ 日本'), 'Música Ñ 日本');
});

test('rootOf picks the deepest root', () => {
  assert.equal(rootOf('/m/a/b.flac', ['/m', '/m/a']), '/m/a');
  assert.equal(rootOf('C:/Music/x.mp3', ['C:\\Music']), 'C:/Music');
  assert.equal(rootOf('/x/y.mp3', ['/m']), null);
});

test('planMoveTo keeps names and skips files already there', () => {
  const m = planMoveTo([{ id: '1', path: '/m/a/x.flac' }, { id: '2', path: '/m/b/y.flac' }], '/m/b');
  assert.deepEqual(m, [{ id: '1', from: '/m/a/x.flac', to: '/m/b/x.flac' }]);
});

test('planAutosort nests under genre folders without nesting twice', () => {
  const tracks = [
    { id: '1', path: '/m/Artist/Album/1.flac', genre: 'Rock' },
    { id: '2', path: '/m/Jazz/Artist/Album/2.flac', genre: 'Rock' },
    { id: '3', path: '/m/Rock/A/3.flac', genre: 'Rock' },
    { id: '4', path: '/m/loose.mp3' },
    { id: '5', path: '/elsewhere/5.mp3', genre: 'Rock' },
  ];
  const m = planAutosort(tracks, ['/m'], 'Unknown genre', ['Jazz', 'Rock']);
  assert.deepEqual(m.map((x) => x.to), ['/m/Rock/Artist/Album/1.flac', '/m/Rock/Artist/Album/2.flac', '/m/Unknown genre/loose.mp3']);
  const one = [{ id: '2', path: '/m/Jazz/A/2.flac', genre: 'Rock' }];
  assert.deepEqual(planAutosort(one, ['/m'], 'U').map((x) => x.to), ['/m/Rock/Jazz/A/2.flac']);
  assert.deepEqual(planAutosort(one, ['/m'], 'U', ['Jazz']).map((x) => x.to), ['/m/Rock/A/2.flac']);
  assert.deepEqual(reverse(m)[0], { id: '4', from: '/m/Unknown genre/loose.mp3', to: '/m/loose.mp3' });
});
