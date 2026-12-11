import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planScan, matchMoves } from './moves.js';

test('plan and moves: unchanged skipped, moved files keep their id', () => {
  const known = [
    { id: 1, path: '/m/a/1.flac', size: 10, mtime: 100, fingerprint: 'f1' },
    { id: 2, path: '/m/a/2.flac', size: 20, mtime: 100, fingerprint: 'f2' },
    { id: 3, path: '/m/a/3.flac', size: 30, mtime: 100, fingerprint: 'f3' },
  ];
  const seen = [
    { path: '/m/a/1.flac', size: 10, mtime: 100.4 },
    { path: '/m/b/2.flac', size: 20, mtime: 300 },
    { path: '/m/a/4.flac', size: 40, mtime: 300 },
  ];
  const plan = planScan(known, seen);
  assert.deepEqual(plan.unchanged.map((k) => k.id), [1]);
  assert.deepEqual(plan.toRead.map((f) => f.path), ['/m/b/2.flac', '/m/a/4.flac']);
  assert.deepEqual(plan.missing.map((k) => k.id), [2, 3]);
  const m = matchMoves(plan.missing, [
    { path: '/m/b/2.flac', fingerprint: 'f2' },
    { path: '/m/a/4.flac', fingerprint: 'f4' },
  ]);
  assert.deepEqual(m.moves.map((x) => [x.id, x.to.path]), [[2, '/m/b/2.flac']]);
  assert.deepEqual(m.added.map((x) => x.path), ['/m/a/4.flac']);
  assert.deepEqual(m.removed.map((x) => x.id), [3]);
});
