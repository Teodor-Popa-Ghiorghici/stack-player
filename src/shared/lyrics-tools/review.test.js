import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { reviewRows, countRows, problemKey } from './review.js';
import { parseReply } from '../lyrics/reply.js';

const songs = [
  { id: 'S0001', duration: 30 },
  { id: 'S0002', duration: 30 },
  { id: 'S0003', duration: 30 },
  { id: 'S0004', duration: 30 },
  { id: 'S0005', duration: 30 },
];
const REPLY = `Sure! Here you go.
LYRICPACK v1
=== id: S0001
status: synced
source: https://lrclib.net/x
[00:01.00]one
[00:02.00]two
=== end
=== id: S0002
status: synced
source: none
[00:01.00]one
[00:45.00]too late
=== end
=== id: S0003
status: instrumental
source: none
=== end
=== id: S0004
status: unsynced
source: none
plain one
plain two
=== end
I'm sorry, I can't provide the lyrics for the last song.`;

test('statuses: synced, problems (late stamp), instrumental, unsynced, refusal = not found', () => {
  const rows = reviewRows(parseReply(REPLY, songs));
  assert.deepEqual(rows.map((r) => r.category), ['synced', 'problems', 'instrumental', 'unsynced', 'notfound']);
  assert.deepEqual(rows.map((r) => r.save), [true, false, false, true, false]);
  assert.equal(rows[1].canSave, true, 'a song with problems can still be ticked');
  assert.deepEqual(rows[1].problems, [{ key: 'lyricstools:problem.late', params: { count: 1 } }]);
  assert.deepEqual(countRows(rows), { synced: 1, unsynced: 1, instrumental: 1, notfound: 1, found: 0, problems: 1 });
});

test('every B06 problem message has a key in the English locale', () => {
  const en = JSON.parse(readFileSync(new URL('../../../locales/en/lyricstools.json', import.meta.url), 'utf8'));
  const msgs = ['no LYRICPACK block found', 'reply cut off', 'line 4: bad timestamp', 'line 2: out of order', 'line 9: something new',
    'unknown status "maybe"', 'lyrics given for instrumental', 'too many lines, kept 10000', '3 timestamps past the end of the song', 'whatever'];
  for (const m of msgs) {
    const k = problemKey(m).key.replace('lyricstools:', '').split('.');
    assert.equal(typeof en[k[0]]?.[k[1]], 'string', `${m} -> ${k.join('.')}`);
  }
  /* B06's own strings: every literal message in reply*.js maps to a key that is not "other" */
  const dir = new URL('../lyrics/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => /^reply.*\.js$/.test(n) && !n.includes('test'))) {
    for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/problems\.(?:push|unshift)\(\s*'([^']+)'/g))
      assert.notEqual(problemKey(m[1]).key, 'lyricstools:problem.other', m[1]);
  }
});
