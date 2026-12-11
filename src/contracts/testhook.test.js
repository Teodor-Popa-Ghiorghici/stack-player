import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestHook } from './testhook.js';
import { createCommands } from './commands.js';
import { createNullEngine } from './engine.js';

test('hook runs commands and reports state', async () => {
  const commands = createCommands();
  const engine = createNullEngine({ now: () => 0 });
  commands.register({ id: 'app.ping', labelKey: 'app:ping', run: () => 'pong' });
  const hook = createTestHook({
    ready: Promise.resolve(),
    commands,
    engine,
    state: () => ({ lang: 'en' }),
  });
  assert.equal(await hook.ready, true);
  assert.equal(await hook.run('app.ping'), 'pong');
  assert.deepEqual(hook.state(), { engine: 'idle', pos: 0, commands: 1, lang: 'en' });
  assert.equal(hook.perf().commands[0].id, 'app.ping');
  assert.deepEqual(hook.commandIds?.(), ['app.ping']);
  await assert.rejects(hook.tap.start(), /B04/);
});
