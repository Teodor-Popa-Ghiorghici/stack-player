import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visibleRange, gridColumns, scrollToShow, navigate } from './window.js';

test('visibleRange builds only the rows on screen plus overscan', () => {
  assert.deepEqual(visibleRange({ scrollTop: 0, viewport: 300, rowHeight: 30, total: 100000 }), { start: 0, end: 17 });
  const r = visibleRange({ scrollTop: 30000 * 30, viewport: 300, rowHeight: 30, total: 100000, overscan: 2 });
  assert.deepEqual(r, { start: 29998, end: 30013 });
  assert.deepEqual(visibleRange({ scrollTop: 1e9, viewport: 300, rowHeight: 30, total: 50 }), { start: 50, end: 50 });
  assert.deepEqual(visibleRange({ scrollTop: 0, viewport: 300, rowHeight: 30, total: 0 }), { start: 0, end: 0 });
});

test('gridColumns fits tiles and stretches them', () => {
  assert.deepEqual(gridColumns({ width: 1000, minTile: 160, gap: 16 }), { cols: 5, tile: 187 });
  assert.deepEqual(gridColumns({ width: 100, minTile: 160, gap: 16 }), { cols: 1, tile: 100 });
});

test('scrollToShow moves only when the row is off screen', () => {
  assert.equal(scrollToShow({ row: 5, rowHeight: 30, scrollTop: 0, viewport: 300 }), null);
  assert.equal(scrollToShow({ row: 20, rowHeight: 30, scrollTop: 0, viewport: 300 }), 330);
  assert.equal(scrollToShow({ row: 2, rowHeight: 30, scrollTop: 200, viewport: 300 }), 60);
});

test('navigate walks lists and grids and stays inside', () => {
  const g = { cols: 4, total: 10, page: 2 };
  assert.equal(navigate({ ...g, index: -1, key: 'ArrowDown' }), 0);
  assert.equal(navigate({ ...g, index: 1, key: 'ArrowDown' }), 5);
  assert.equal(navigate({ ...g, index: 8, key: 'ArrowDown' }), 9);
  assert.equal(navigate({ ...g, index: 5, key: 'ArrowLeft' }), 4);
  assert.equal(navigate({ ...g, index: 0, key: 'PageDown' }), 8);
  assert.equal(navigate({ ...g, index: 3, key: 'End' }), 9);
  assert.equal(navigate({ cols: 1, total: 10, page: 3, index: 4, key: 'ArrowRight' }), 4);
  assert.equal(navigate({ cols: 1, total: 0, page: 3, index: 4, key: 'ArrowDown' }), -1);
  assert.equal(navigate({ ...g, index: 2, key: 'x' }), 2);
});
