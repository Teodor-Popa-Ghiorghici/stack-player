import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toSql, incomplete, cleanRules, emptyRules } from './translate.js';

const NOW = Date.UTC(2026, 11, 11);
const DAY = 86400000;

test('rated 4+, not played in 90 days', () => {
  const s = toSql({ match: 'all', rules: [{ field: 'rating', op: 'gte', value: 4 }, { field: 'lastPlayed', op: 'notInLast', value: 90 }] }, { now: NOW });
  assert.match(s.where, /^\(coalesce\(\(SELECT r\.stars .*\) >= \? AND \(\(SELECT MAX\(p\.at\).*\) IS NULL OR .* < \?\)\)$/);
  assert.deepEqual(s.args, [4, NOW - 90 * DAY]);
  assert.equal(s.limit, null);
  assert.equal(s.order, 't.sort_artist, t.sort_album, t.disc_no, t.track_no, t.id');
});

test('any joins with OR; nested groups are bracketed', () => {
  const s = toSql({ match: 'any', rules: [{ field: 'genre', op: 'is', value: 'Jazz' }, { match: 'all', rules: [{ field: 'year', op: 'between', value: 1990, value2: 1980 }, { field: 'label', op: 'hasNot', value: 'skip' }] }] }, { now: NOW });
  assert.equal(s.where, "(lower(coalesce(t.genre, '')) = ? OR (t.year BETWEEN ? AND ? AND t.id NOT IN (SELECT l.track_id FROM labels l WHERE l.label = ?)))");
  assert.deepEqual(s.args, ['jazz', 1980, 1990, 'skip']);
});

test('values never reach the SQL text', () => {
  const evil = "x'); DROP TABLE tracks; --";
  const s = toSql({ match: 'all', rules: [{ field: 'title', op: 'contains', value: evil }, { field: 'label', op: 'has', value: evil }] }, { now: NOW });
  assert.ok(!s.where.includes('DROP'));
  assert.deepEqual(s.args, [evil.toLowerCase(), evil]);
  assert.equal(toSql({ match: 'all', rules: [{ field: 't.id; DROP', op: 'is', value: 1 }] }, { now: NOW }).where, '1');
  assert.equal(toSql({ match: 'all', rules: [], sort: 'title; DROP' }, { now: NOW }).order.includes('DROP'), false);
});

test('text operators: starts and ends count characters, not bytes', () => {
  assert.deepEqual(toSql({ match: 'all', rules: [{ field: 'title', op: 'startsWith', value: 'Ölm' }] }, { now: NOW }), {
    where: 'substr(lower(t.title), 1, ?) = ?', args: [3, 'ölm'], order: 't.sort_artist, t.sort_album, t.disc_no, t.track_no, t.id', limit: null,
  });
  assert.deepEqual(toSql({ match: 'all', rules: [{ field: 'album', op: 'endsWith', value: '夜明け' }] }, { now: NOW }).args, [3, '夜明け']);
});

test('dates: in the last N days, before and after a day', () => {
  assert.deepEqual(toSql({ match: 'all', rules: [{ field: 'added', op: 'inLast', value: '7' }] }, { now: NOW }).args, [NOW - 7 * DAY]);
  const b = toSql({ match: 'all', rules: [{ field: 'added', op: 'before', value: '2026-01-02' }, { field: 'lastPlayed', op: 'after', value: '2026-01-02' }] }, { now: NOW });
  assert.equal(b.where.split(' AND ').length, 2);
  assert.deepEqual(b.args, [Date.UTC(2026, 0, 2), Date.UTC(2026, 0, 3)]);
});

test('incomplete rules are skipped and reported; no rules select everything', () => {
  const g = { match: /** @type {'all'} */ ('all'), rules: [{ field: 'rating', op: 'gte', value: '' }, { field: 'title', op: 'contains', value: 'a' }, { match: /** @type {'any'} */ ('any'), rules: [{ field: 'year', op: 'between', value: 1 }] }] };
  assert.deepEqual(incomplete(g), [[0], [2, 0]]);
  assert.deepEqual(toSql(g, { now: NOW }), { where: 'instr(lower(t.title), ?) > 0', args: ['a'], order: 't.sort_artist, t.sort_album, t.disc_no, t.track_no, t.id', limit: null });
  assert.equal(toSql(emptyRules(), { now: NOW }).where, '1');
  assert.equal(toSql({ match: 'all', rules: [{ field: 'rating', op: 'contains', value: 3 }] }, { now: NOW }).where, '1', 'an operator of another type');
});

test('limit, sort and direction', () => {
  const s = toSql({ match: 'all', rules: [], limit: 25.7, sort: 'plays', desc: true }, { now: NOW });
  assert.equal(s.limit, 25);
  assert.equal(s.order, '(SELECT COUNT(*) FROM plays p WHERE p.track_id = t.id) DESC, t.id');
  assert.equal(toSql({ match: 'all', rules: [], sort: 'random' }, { now: NOW, seed: 42.9 }).order, '((t.id * 2654435761 + 42) % 4294967291), t.id');
  assert.equal(toSql({ match: 'all', rules: [], sort: 'random' }, { now: NOW, seed: /** @type {any} */ ('1; DROP') }).order, '((t.id * 2654435761 + 0) % 4294967291), t.id');
  assert.equal(toSql({ match: 'all', rules: [], sort: 'rating', desc: true }, { now: NOW }).order, 'coalesce((SELECT r.stars FROM ratings r WHERE r.track_id = t.id), 0) DESC, t.id');
  assert.equal(toSql({ match: 'all', rules: [], limit: -1 }, { now: NOW }).limit, null);
});

test('cleanRules keeps only the schema', () => {
  const c = cleanRules({ match: 'nope', rules: [{ field: 'title', op: 'is', value: { a: 1 }, x: 1 }, 'junk', { match: 'any', rules: [] }], limit: '10', sort: 'evil', desc: 1, extra: true });
  assert.deepEqual(c, { match: 'all', rules: [{ field: 'title', op: 'is', value: '[object Object]' }, { match: 'any', rules: [] }], limit: 10, sort: 'artist', desc: true });
  assert.deepEqual(cleanRules(null), emptyRules());
});
