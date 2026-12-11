import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLrcIndex, matchLrc, normalize, splitPath } from './match.js';

test('normalize ignores case, accents, punctuation, feat. credits and remaster notes', () => {
  assert.equal(normalize('Café del Mar (2019 Remaster)'), 'cafe del mar');
  assert.equal(normalize('Song Title feat. Someone Else'), 'song title');
  assert.equal(normalize('Rock & Roll!'), 'rock and roll');
  assert.equal(normalize("Don't Stop [Live]"), 'don t stop');
  assert.equal(normalize(undefined), '');
});

test('paths: both separators and case-insensitive extensions', () => {
  assert.deepEqual(splitPath('C:\\Music\\A\\01 Song.FLAC'), {
    dir: 'C:/Music/A',
    stem: '01 Song',
    ext: 'flac',
  });
  assert.deepEqual(splitPath('noext'), { dir: '', stem: 'noext', ext: '' });
});

test('same base name beside the track wins first', () => {
  const m = matchLrc(
    { path: 'C:\\Music\\Album\\01 Song.flac', title: 'Song', artist: 'A' },
    [{ path: '/lyrics/A - Song.lrc' }, { path: 'C:/Music/Album/01 Song.LRC' }],
    { lyricsDirs: ['/lyrics'] },
  );
  assert.deepEqual(m, { path: 'C:/Music/Album/01 Song.LRC', by: 'basename' });
});

test('lyrics folder by "artist - title", duration checked when known', () => {
  const cands = [
    { path: '/lyrics/Artist - Café Song.lrc' },
    { path: '/other/Artist - Café Song.lrc' },
  ];
  const idx = createLrcIndex(cands, { lyricsDirs: ['/lyrics/'] });
  assert.deepEqual(
    idx.match({ path: '/m/x.mp3', artist: 'artist', title: 'Cafe Song', duration: 200 }),
    {
      path: '/lyrics/Artist - Café Song.lrc',
      by: 'folder',
    },
  );
  const timed = createLrcIndex([{ path: '/lyrics/A - B.lrc', length: 100 }], {
    lyricsDirs: ['/lyrics'],
  });
  assert.equal(timed.match({ path: '/m/x.mp3', artist: 'A', title: 'B', duration: 110 }), null);
});

test('tags plus duration within 3 s', () => {
  const cands = [
    { path: '/dl/1.lrc', artist: 'Band', title: 'Tune', length: 240 },
    { path: '/dl/2.lrc', artist: 'Band', title: 'Tune', length: 200.5 },
    { path: '/dl/3.lrc', artist: 'Band', title: 'Other' },
  ];
  const idx = createLrcIndex(cands);
  assert.deepEqual(idx.match({ path: '/m/t.flac', artist: 'BAND', title: 'tune', duration: 203 }), {
    path: '/dl/2.lrc',
    by: 'tags',
  });
  assert.equal(
    idx.match({ path: '/m/t.flac', artist: 'Band', title: 'Tune', duration: 220 }),
    null,
  );
  assert.equal(
    idx.match({ path: '/m/t.flac', artist: 'Band', title: 'Other', duration: 220 }),
    null,
  );
  assert.equal(idx.match({ path: '/m/t.flac' }), null);
});

test('ignores non-lrc files and scales to a big folder', () => {
  const cands = Array.from({ length: 20000 }, (_, i) => ({
    path: `/l/Artist ${i} - Title ${i}.lrc`,
  }));
  cands.push({ path: '/l/song.txt' });
  const idx = createLrcIndex(cands, { lyricsDirs: ['/l'] });
  const t0 = performance.now();
  for (let i = 0; i < 20000; i += 7)
    assert.equal(
      idx.match({ path: `/m/${i}.flac`, artist: `Artist ${i}`, title: `Title ${i}` })?.by,
      'folder',
    );
  assert.ok(performance.now() - t0 < 2000);
  assert.equal(matchLrc({ path: '/l/song.mp3' }, cands), null);
});
