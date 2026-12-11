import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPager } from './pager.js';

const source = (n) => {
  const calls = [];
  return {
    calls,
    fetch: async (offset, limit) => {
      calls.push(offset);
      return { items: Array.from({ length: Math.max(0, Math.min(limit, n - offset)) }, (_, k) => offset + k), total: n };
    },
  };
};

test('loads the first page, then pages on demand', async () => {
  const s = source(1000);
  const p = createPager({ fetch: s.fetch, pageSize: 100 });
  assert.equal(p.total(), -1);
  await p.ready();
  assert.equal(p.total(), 1000);
  assert.equal(p.get(5), 5);
  assert.equal(p.get(450), undefined);
  await p.ensure(440, 460);
  assert.equal(p.get(450), 450);
  assert.deepEqual(s.calls, [0, 400]);
  assert.deepEqual(await p.slice(198, 202), [198, 199, 200, 201]);
});

test('keeps at most maxPages and drops the least recently used', async () => {
  const s = source(10000);
  const p = createPager({ fetch: s.fetch, pageSize: 10, maxPages: 4 });
  await p.ensure(0, 40);
  p.get(0);
  await p.ensure(40, 50);
  assert.equal(p.get(0), 0, 'page 0 was used recently, so it stayed');
  const before = s.calls.length;
  p.get(15);
  assert.equal(s.calls.length, before + 1, 'page 1 was dropped and is fetched again');
});

test('a reset drops answers for the old generation', async () => {
  let n = 100;
  const p = createPager({ fetch: async (o, l) => ({ items: Array.from({ length: Math.min(l, n - o) }, (_, k) => `${n}:${o + k}`), total: n }), pageSize: 10 });
  await p.ready();
  n = 5;
  p.reset();
  await p.ready();
  assert.equal(p.total(), 5);
  assert.equal(p.get(0), '5:0');
  let changed = 0;
  p.onChange(() => changed++);
  await p.ensure(0, 5);
  assert.equal(changed, 0, 'already loaded pages do not refetch');
});
