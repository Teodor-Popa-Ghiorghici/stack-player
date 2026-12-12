import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holderOf } from './holder.js';

test('names the program holding the card', () => {
  /** @type {Record<string, string>} */
  const files = { '/proc/asound/card1/pcm0p/sub0/status': 'state: RUNNING\nowner_pid   : 812\n', '/proc/812/comm': 'pipewire\n', '/proc/asound/Audio/pcm3p/sub0/status': 'owner_pid : 9' };
  const fs = { read: (/** @type {string} */ p) => files[p] ?? null };
  assert.equal(holderOf('hw:1,0', fs), 'pipewire');
  assert.equal(holderOf('hw:CARD=Audio,DEV=3', fs), 'pid 9');
  assert.equal(holderOf('hw:2', fs), null);
  assert.equal(holderOf('default', fs), null);
});
