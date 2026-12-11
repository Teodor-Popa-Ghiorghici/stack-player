import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx } from './index.mjs';

test('a known entry covers a row only when every problem is the known one', () => {
  const ctx = makeCtx('/nowhere', /** @type {any} */ (null));
  assert.match(ctx.known('decode:flac', ['residual -105.3 dB']), /^known \(B09/);
  assert.match(ctx.known('gapless:flac', ['residual -105.3 dB', 'join 1: silence 3, clicks 1']), /^FAIL /);
  assert.match(ctx.known('gapless:aac', ['length -8']), /^known/);
  assert.match(ctx.known('gapless:aac', ['length -9']), /^FAIL /);
  assert.match(ctx.known('decode:alac', ['unsupported']), /^known/);
  assert.match(ctx.known('decode:mp3', ['unsupported']), /^FAIL unsupported$/);
});
