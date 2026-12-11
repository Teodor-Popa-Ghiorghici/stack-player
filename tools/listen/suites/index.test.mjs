import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, KNOWN } from './index.mjs';

/* B04's entries, kept here to test the mechanism after B09 emptied the list */
const SAMPLE = [
  { match: /^(decode|gapless):(alac|aiff|wavpack)$/, problem: /^unsupported$/, owner: 'B09', why: 'x' },
  { match: /^(decode|gapless):(wav|flac)$/, problem: /^residual -1[0-3]\d\.\d dB$/, owner: 'B09', why: 'x' },
  { match: /^gapless:aac$/, problem: /^length -8$/, owner: 'B09', why: 'x' },
];

test('no tracked decode gaps remain (B09)', () => {
  assert.deepEqual(KNOWN, []);
  assert.match(makeCtx('/nowhere', /** @type {any} */ (null)).known('decode:alac', ['unsupported']), /^FAIL/);
});

test('a known entry covers a row only when every problem is the known one', () => {
  const ctx = makeCtx('/nowhere', /** @type {any} */ (null), SAMPLE);
  assert.match(ctx.known('decode:flac', ['residual -105.3 dB']), /^known \(B09/);
  assert.match(ctx.known('gapless:flac', ['residual -105.3 dB', 'join 1: silence 3, clicks 1']), /^FAIL /);
  assert.match(ctx.known('gapless:aac', ['length -8']), /^known/);
  assert.match(ctx.known('gapless:aac', ['length -9']), /^FAIL /);
  assert.match(ctx.known('decode:alac', ['unsupported']), /^known/);
  assert.match(ctx.known('decode:mp3', ['unsupported']), /^FAIL unsupported$/);
});
