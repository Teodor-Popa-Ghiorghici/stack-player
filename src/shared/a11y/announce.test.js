import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackLine, createGate } from './announce.js';

test('a track change says its title and artist; nothing for no track', () => {
  assert.deepEqual(trackLine({ id: '1', title: 'Song', artist: 'Band' }), { key: 'a11y:announce.track', p: { title: 'Song', artist: 'Band', hasArtist: 'yes' } });
  assert.equal(trackLine({ id: '1', title: 'X' })?.p.hasArtist, 'no');
  assert.equal(trackLine(null), null);
  assert.equal(trackLine({ id: '2' }), null);
});

test('the same track twice in a moment is said once', () => {
  const gate = createGate(2000);
  assert.equal(gate('a', 0), true);
  assert.equal(gate('a', 500), false);
  assert.equal(gate('b', 600), true);
  assert.equal(gate('b', 5000), true);
});
