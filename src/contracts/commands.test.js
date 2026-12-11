import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCommands } from './commands.js';

test('register, run, list', async () => {
  const c = createCommands();
  let on = false;
  c.register({
    id: 'player.toggle',
    labelKey: 'player:toggle',
    keys: ['Space'],
    run: () => (on = !on),
    toggled: () => on,
  });
  c.register({ id: 'app.about', labelKey: 'app:about', run: (a) => a * 2 });
  assert.equal(await c.run('app.about', 21), 42);
  await c.run('player.toggle');
  assert.equal(c.get('player.toggle')?.toggled, true);
  assert.deepEqual(
    c.list().map((x) => x.id),
    ['app.about', 'player.toggle'],
  );
});

test('validation and errors', async () => {
  const c = createCommands();
  assert.throws(() => c.register({ id: 'Bad', labelKey: 'x', run() {} }));
  assert.throws(() => c.register({ id: 'a.b', labelKey: '', run() {} }));
  const off = c.register({ id: 'a.b', labelKey: 'a:b', run() {}, enabled: () => false });
  assert.throws(() => c.register({ id: 'a.b', labelKey: 'a:b', run() {} }));
  await assert.rejects(c.run('a.b'), /disabled/);
  await assert.rejects(c.run('a.zz'), /unknown/);
  off();
  assert.equal(c.has('a.b'), false);
});

test('ran and failed events', async () => {
  const c = createCommands();
  const seen = [];
  c.events.on('ran', (e) => seen.push(['ran', e.id]));
  c.events.on('failed', (e) => seen.push(['failed', e.id]));
  c.register({ id: 'a.ok', labelKey: 'a:ok', run() {} });
  c.register({
    id: 'a.bad',
    labelKey: 'a:bad',
    run() {
      throw new Error('x');
    },
  });
  await c.run('a.ok');
  await assert.rejects(c.run('a.bad'));
  assert.deepEqual(seen, [
    ['ran', 'a.ok'],
    ['failed', 'a.bad'],
  ]);
});

test('B11: when and hidden', async () => {
  const { createCommands } = await import('./commands.js');
  const c = createCommands();
  let on = false;
  c.register({ id: 'a.b', labelKey: 'a:b', run: () => 1, when: () => on, hidden: true });
  assert.equal(c.active?.('a.b'), false);
  on = true;
  assert.equal(c.active?.('a.b'), true);
  assert.equal(c.active?.('a.none'), false);
  assert.equal(c.get('a.b')?.hidden, true);
  assert.equal(await c.run('a.b'), 1, 'when scopes keys, not run()');
});
