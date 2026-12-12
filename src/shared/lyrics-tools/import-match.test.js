import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchImports } from './import-match.js';

const tracks = [
  { id: '1', path: '/music/Album/01 Intro.flac', artist: 'Cobalt', title: 'Intro', duration: 60 },
  { id: '2', path: '/music/Album/02 Harbour.flac', artist: 'Cobalt', title: 'Harbour', duration: 200 },
  { id: '3', path: '/music/Other/01 Intro.flac', artist: 'Else', title: 'Intro', duration: 300 },
  { id: '4', path: '/music/Album/04 Tide.flac', artist: 'Cobalt', title: 'Tide (2019 Remaster)', duration: 180 },
];

test('base name, Artist - Title, and tags plus duration; each file used once', () => {
  const files = [
    { path: '/dl/lrc/01 Intro.lrc', length: 61 },
    { path: '/dl/lrc/Cobalt - Harbour.lrc' },
    { path: '/dl/lrc/random.lrc', artist: 'cobalt', title: 'tide', length: 181 },
    { path: '/dl/lrc/notes.txt' },
  ];
  const { matches, unmatched } = matchImports(files, tracks);
  const got = Object.fromEntries(matches.map((m) => [m.track.id, [m.lrc.path, m.by]]));
  assert.deepEqual(got['1'], ['/dl/lrc/01 Intro.lrc', 'name']);
  assert.deepEqual(got['2'], ['/dl/lrc/Cobalt - Harbour.lrc', 'folder']);
  assert.deepEqual(got['4'], ['/dl/lrc/random.lrc', 'tags']);
  assert.equal(got['3'], undefined, 'the same base name with another length is another song, and the file is taken');
  assert.deepEqual(unmatched.map((f) => f.path), ['/dl/lrc/notes.txt']);
});

test('an .lrc beside its song matches by base name', () => {
  const { matches } = matchImports([{ path: '/music/Other/01 Intro.lrc' }], tracks);
  assert.equal(matches[0].track.id, '3');
  assert.equal(matches[0].by, 'basename');
});
