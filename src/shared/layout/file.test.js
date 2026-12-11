import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLayoutFile, emptyLayoutFile, docFor, makeProfile, FORMAT } from './file.js';
import { moveButton } from './edits.js';
import { preset } from './presets.js';

test('a file round-trips; bad parts are dropped, never thrown', () => {
  const mine = moveButton(/** @type {any} */ (preset('hifi-rack')), 'play', 'chin', 0);
  const f = { ...emptyLayoutFile(), preset: 'hifi-rack', docs: { 'hifi-rack': mine } };
  const back = parseLayoutFile(JSON.parse(JSON.stringify(f)));
  assert.deepEqual(back.docs['hifi-rack'], mine);
  assert.deepEqual(docFor(back).bars.chin.items[0], 'play');
  /** @type {string[]} */
  const logs = [];
  const odd = parseLayoutFile({ format: FORMAT, preset: 'nope', docs: { minimal: { v: 1, root: { k: 'panel', panel: 'zz' } }, other: mine }, profiles: { x: { preset: 'minimal' } } }, { log: (m) => logs.push(m) });
  assert.equal(odd.preset, 'hifi-rack');
  assert.deepEqual(odd.docs, {});
  assert.deepEqual(odd.profiles, {});
  assert.ok(logs.some((l) => /layout minimal dropped: root: panel zz/.test(l)));
  assert.deepEqual(parseLayoutFile('junk'), emptyLayoutFile());
  assert.deepEqual(docFor(emptyLayoutFile(), 'pocket'), preset('pocket'));
});

test('a layout naming an unknown command is dropped when commands are known', () => {
  const doc = { ...preset('minimal'), buttons: { ...(/** @type {any} */ (preset('minimal'))).buttons, play: { slot: 'play', cmd: 'gone.away' } } };
  const f = parseLayoutFile({ format: FORMAT, docs: { minimal: doc } }, { commands: (c) => c !== 'gone.away' });
  assert.deepEqual(f.docs, {});
});

test('profiles bundle theme, layout and keys', () => {
  const p = makeProfile('  Night  ', { theme: 'studio-dark', preset: 'pocket', doc: /** @type {any} */ (preset('pocket')), keys: { v: 1 } });
  assert.equal(p.name, 'Night');
  const back = parseLayoutFile({ format: FORMAT, profiles: { Night: p } });
  assert.deepEqual(back.profiles.Night, p);
  assert.throws(() => makeProfile('   ', /** @type {any} */ ({})), /needs a name/);
});
