import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createIpcLibrary, selectLibrary } from './client.js';

function fakeBridge() {
  /** @type {any[]} */
  const calls = [];
  /** @type {((e: string, d: any) => void) | null} */
  let listener = null;
  let covers = 0;
  return {
    calls,
    fire: (/** @type {string} */ e, /** @type {any} */ d) => listener?.(e, d),
    bridge: {
      call: async (/** @type {string} */ m, /** @type {any[]} */ ...a) => (calls.push([m, ...a]), { m }),
      cover: async () => (covers++, Uint8Array.from([1, 2, 3])),
      on: (/** @type {any} */ fn) => ((listener = fn), () => (listener = null)),
    },
    covers: () => covers,
  };
}

test('IPC library forwards calls, re-emits events, caches cover URLs', async () => {
  const f = fakeBridge();
  const lib = createIpcLibrary(f.bridge);
  await lib.tracks({ limit: 5 });
  await lib.search('x', 3);
  assert.deepEqual(f.calls, [['tracks', { limit: 5 }], ['search', 'x', 3]]);
  /** @type {any[]} */
  const got = [];
  lib.events.on('changed', (d) => got.push(d));
  f.fire('changed', { added: 1, removed: 0, updated: 0 });
  assert.deepEqual(got, [{ added: 1, removed: 0, updated: 0 }]);
  const u1 = await lib.cover('a'.repeat(40), 100);
  const u2 = await lib.cover('a'.repeat(40), 128);
  assert.equal(u1, u2);
  assert.match(String(u1), /^blob:/);
  assert.equal(f.covers(), 1);
  lib.dispose();
});

test('selectLibrary: db when asked and available, fake otherwise', async () => {
  const f = fakeBridge();
  const db = await selectLibrary({ source: 'db', bridge: f.bridge });
  await db.albums();
  assert.equal(f.calls[0][0], 'albums');
  const fake = await selectLibrary({ source: 'fake', bridge: f.bridge, fakeData: async () => ({ tracks: [] }) });
  assert.equal((await fake.tracks()).total, 0);
});
