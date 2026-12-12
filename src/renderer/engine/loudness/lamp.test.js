import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLamps, HOLD_MS } from './lamp.js';

test('lamps light on a report and go out after the hold; clips are counted', () => {
  const l = createLamps();
  assert.deepEqual(l.state(0), { clip: false, limiting: false, reduction: 0, clips: 0, maxReduction: 0, peak: 0 });
  l.report({ red: 0.2, clip: 0, peak: 0.8 }, 100);
  assert.equal(l.state(100).limiting, false); /* shaving overs only */
  l.report({ red: 3, clip: 2, peak: 1 }, 200);
  assert.equal(l.state(300).clip, true);
  assert.equal(l.state(300).limiting, true);
  assert.equal(l.state(300).reduction, 3);
  assert.equal(l.state(200 + HOLD_MS).clip, false);
  assert.equal(l.state(200 + HOLD_MS).clips, 2);
  l.reset();
  assert.equal(l.state(300).clips, 0);
});
