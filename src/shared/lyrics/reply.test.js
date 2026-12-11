import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReply, scanReply } from './reply.js';

const songs = [
  { id: 'S1', duration: 200 },
  { id: 'S2', duration: 180 },
  { id: 'S3', duration: 240 },
  { id: 'S4', duration: 100 },
];

const good = `Sure! Here are the lyrics I found.

\`\`\`
LYRICPACK v1
=== id: S1
status: synced
source: https://example.org/s1
[00:01.00] First line
[00:03.50] Second line
=== end
=== id: S2
status: unsynced
source: none
Just words
More words
=== end
=== id: S3
status: instrumental
source: none
=== end
=== id: S4
status: notfound
source: none
=== end
\`\`\`

Let me know if you need anything else.`;

test('a clean reply among chatter and a code fence', () => {
  const r = parseReply(good, songs);
  assert.equal(r.found, true);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(
    r.songs.map((s) => [s.id, s.status, s.ok]),
    [
      ['S1', 'synced', true],
      ['S2', 'unsynced', true],
      ['S3', 'instrumental', true],
      ['S4', 'notfound', true],
    ],
  );
  assert.equal(r.songs[0].source, 'https://example.org/s1');
  assert.equal(r.songs[0].doc?.meta.source, 'https://example.org/s1');
  assert.deepEqual(
    r.songs[0].doc?.lines.map((l) => [l.t, l.text]),
    [
      [1, 'First line'],
      [3.5, 'Second line'],
    ],
  );
  assert.deepEqual(
    r.songs[1].doc?.lines.map((l) => l.text),
    ['Just words', 'More words'],
  );
  assert.deepEqual(r.counts, {
    synced: 1,
    unsynced: 1,
    instrumental: 1,
    notfound: 1,
    found: 0,
    missing: 0,
    problems: 0,
  });
});

test('Windows line endings and markdown decoration', () => {
  const text = good
    .replace(/\n/g, '\r\n')
    .replace('status: synced', '**status:** synced')
    .replace('=== end', '> === end');
  const r = parseReply(text, songs);
  assert.deepEqual(r.problems, []);
  assert.equal(r.songs[0].status, 'synced');
  assert.equal(r.songs[0].ok, true);
});

test('a refusal: nothing parsed, every song missing, nothing thrown', () => {
  const r = parseReply(
    "I'm sorry, but I can't provide the full lyrics of copyrighted songs.",
    songs,
  );
  assert.equal(r.found, false);
  assert.deepEqual(r.problems, ['no LYRICPACK block found']);
  assert.ok(r.songs.every((s) => s.status === 'missing' && !s.ok));
  assert.equal(r.counts.missing, 4);
});

test('partial reply: entries before the cut are kept, the cut one is flagged', () => {
  const cut = good.slice(0, good.indexOf('More words'));
  const r = parseReply(cut, songs);
  assert.deepEqual(r.problems, ['reply cut off']);
  assert.equal(r.songs[0].ok, true);
  assert.equal(r.songs[1].status, 'unsynced');
  assert.ok(r.songs[1].problems.some((p) => p.includes('not finished')));
  assert.equal(r.songs[2].status, 'missing');
});

test('per-entry refusals and claims that do not match the content', () => {
  const text = `LYRICPACK v1
=== id: S1
status: synced
source: none
I can't share these lyrics, but you can find them on a lyrics site.
=== end
=== id: S2
status: synced
source: not a url
=== end
=== id: S3
status: instrumental
[00:01.00] words anyway
=== end
=== id: S9
status: notfound
=== end
=== id: S4
status: maybe
=== end`;
  const r = parseReply(text, songs);
  assert.equal(r.songs[0].status, 'unsynced');
  assert.ok(r.songs[0].problems.includes('no timestamps, kept as unsynced'));
  assert.equal(r.songs[1].status, 'notfound');
  assert.ok(r.songs[1].problems.includes('source is not a web address'));
  assert.ok(r.songs[1].problems.includes('no lyrics in the entry'));
  assert.equal(r.songs[2].status, 'instrumental');
  assert.ok(r.songs[2].problems.includes('lyrics given for instrumental'));
  assert.ok(r.songs[3].problems[0].startsWith('unknown status'));
  assert.deepEqual(
    r.unknown.map((u) => [u.id, u.problems[0]]),
    [['S9', 'id not in the manifest']],
  );
});

test('validation: increasing timestamps below the song length', () => {
  const text = `LYRICPACK v1
=== id: S4
status: synced
source: https://example.org/x
[00:50.00] b
[00:10.00] a
[01:40.00] at the end
[02:00.00] past the end
=== end`;
  const r = parseReply(text, songs);
  const s = r.songs[3];
  assert.equal(s.status, 'synced');
  assert.equal(s.ok, false);
  assert.ok(s.problems.includes('line 2: out of order'));
  assert.ok(s.problems.includes('2 timestamps past the end of the song'));
  assert.deepEqual(
    s.doc?.lines.map((l) => l.text),
    ['a', 'b', 'at the end', 'past the end'],
  );
});

test('"where to find" replies', () => {
  const text = `LYRICPACK v1
=== id: S1
status: found
source: [LRCLIB](https://example.org/lrc/1)
=== end
=== id: S2
status: found
source: none
=== end`;
  const r = parseReply(text, songs.slice(0, 2));
  assert.deepEqual(
    r.songs.map((s) => [s.status, s.source, s.ok]),
    [
      ['found', 'https://example.org/lrc/1', true],
      ['notfound', null, false],
    ],
  );
});

test('sources are never anything but http(s) addresses', () => {
  for (const bad of [
    'javascript:alert(1)',
    'file:///etc/passwd',
    'https://a b',
    'data:text/html,x',
    '<script>',
  ]) {
    const r = parseReply(
      `=== id: S1\nstatus: notfound\nsource: ${bad}\n=== end`,
      songs.slice(0, 1),
    );
    assert.equal(r.songs[0].source, null, bad);
  }
});

test('the same id twice: a complete entry replaces a broken one', () => {
  const text = `=== id: S1\nstatus: synced\n[00:01.00] a\n=== id: S1\nstatus: synced\n[00:01.00] fixed\n=== end`;
  const r = parseReply(text, songs.slice(0, 1));
  assert.deepEqual(r.problems, ['LYRICPACK header missing']);
  assert.equal(r.songs[0].doc?.lines[0].text, 'fixed');
  assert.equal(scanReply(text).entries.length, 2);
});
