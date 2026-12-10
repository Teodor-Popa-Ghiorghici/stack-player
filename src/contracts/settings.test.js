import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSettings, memoryBackend } from './settings.js';

const schemas = [
  {
    area: 'player',
    version: 2,
    defaults: { volume: 1, gapless: true },
    migrations: { 2: (o) => ({ volume: o.vol }) },
  },
];

test('ready migrates and persists', async () => {
  const be = memoryBackend({ player: { _v: 1, vol: 0.4 }, other: { kept: 1 } });
  const s = createSettings({ schemas, backend: be, delayMs: 1 });
  await s.ready();
  assert.equal(s.get('player.volume'), 0.4);
  assert.deepEqual(be.stored.player, { _v: 2, volume: 0.4, gapless: true });
  assert.deepEqual(be.stored.other, { kept: 1 }, 'unknown areas pass through');
});

test('set, subscribe, reset, flush', async () => {
  const be = memoryBackend();
  const s = createSettings({ schemas, backend: be, delayMs: 1000 });
  await s.ready();
  const seen = [];
  const off = s.subscribe('player', (k, v) => seen.push([k, v]));
  s.set('player.volume', 0.5);
  s.set('player.volume', 0.5);
  assert.throws(() => s.set('player.volume', 'x'), /expects number/);
  assert.throws(() => s.set('player.nope', 1), /unknown setting/);
  assert.throws(() => s.get('zzz.a'), /unknown settings area/);
  s.reset('player.volume');
  off();
  s.set('player.gapless', false);
  assert.deepEqual(seen, [
    ['player.volume', 0.5],
    ['player.volume', 1],
  ]);
  await s.flush();
  assert.equal(be.stored.player.gapless, false);
});

test('get before ready throws', () => {
  const s = createSettings({ schemas, backend: memoryBackend() });
  assert.throws(() => s.get('player.volume'), /before ready/);
});
