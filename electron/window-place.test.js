import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState, pickPlacement, remember, displayKey } from './window-place.js';

const rect = (x, y, width, height) => ({ x, y, width, height });
const laptop = { bounds: rect(0, 0, 1920, 1080), workArea: rect(0, 0, 1920, 1040) };
const monitor = { bounds: rect(1920, 0, 2560, 1440), workArea: rect(1920, 0, 2560, 1400) };

test('B00 state migrates onto the display that holds it', () => {
  const st = normalizeState({ x: 2000, y: 100, width: 1000, height: 700, fullscreen: false }, [
    laptop,
    monitor,
  ]);
  assert.equal(st.last, displayKey(monitor));
  const p = pickPlacement(st, [laptop, monitor], laptop);
  assert.deepEqual([p.x, p.y, p.width, p.height], [2000, 100, 1000, 700]);
});

test('per display: each display keeps its own placement', () => {
  let st = normalizeState(null, [laptop]);
  st = remember(st, displayKey(laptop), { ...rect(10, 10, 800, 600), maximized: true });
  st = remember(st, displayKey(monitor), rect(2000, 50, 1600, 1000));
  const both = pickPlacement(st, [laptop, monitor], laptop);
  assert.deepEqual([both.x, both.width], [2000, 1600]);
  /* monitor unplugged: the laptop's own placement comes back, maximized */
  const alone = pickPlacement(st, [laptop], laptop);
  assert.deepEqual([alone.x, alone.y, alone.width, alone.maximized], [10, 10, 800, true]);
});

test('unknown display only: size kept, clamped, centred by the OS', () => {
  const st = remember(normalizeState(null, []), displayKey(monitor), {
    ...rect(2000, 50, 2500, 1300),
    maximized: true,
  });
  const p = pickPlacement(st, [laptop], laptop);
  assert.ok(Number.isNaN(p.x) && Number.isNaN(p.y));
  assert.deepEqual([p.width, p.height, p.maximized], [1920, 1040, true]);
});

test('garbage and first run', () => {
  const p = pickPlacement(normalizeState('x', [laptop]), [laptop], laptop);
  assert.deepEqual([p.width, p.height, p.maximized], [1280, 800, false]);
  const v2 = normalizeState({ v: 2, last: 'nope', byDisplay: { a: { width: 'x' } } }, [laptop]);
  assert.deepEqual(v2, { v: 2, byDisplay: {} });
});
