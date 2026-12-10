import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNullEngine } from './engine.js';

const T = (id, duration = 10) => ({
  id,
  path: `/m/${id}.flac`,
  title: id,
  artist: 'a',
  album: 'b',
  duration,
});

test('clock follows play, pause and seek', async () => {
  let ms = 0;
  const e = createNullEngine({ now: () => ms });
  await e.queue.set([T('a'), T('b')]);
  assert.equal(e.state(), 'paused');
  await e.play();
  ms += 2500;
  assert.equal(e.clock(), 2.5);
  e.pause();
  ms += 5000;
  assert.equal(e.clock(), 2.5);
  e.seek(8);
  await e.play();
  ms += 5000;
  assert.equal(e.clock(), 10);
  assert.equal(e.state(), 'ended');
});

test('queue next, prev, add, move, remove', async () => {
  const e = createNullEngine({ now: () => 0 });
  const states = [];
  e.events.on('state', (s) => states.push(s.state));
  await e.queue.set([T('a'), T('b'), T('c')]);
  assert.equal(await e.queue.next(), true);
  assert.equal(e.current()?.id, 'b');
  e.queue.add([T('x')], 0);
  assert.equal(e.queue.index(), 2);
  e.queue.move(2, 0);
  assert.equal(e.queue.index(), 0);
  assert.deepEqual(
    e.queue.list().map((t) => t.id),
    ['b', 'x', 'a', 'c'],
  );
  e.queue.remove(1);
  assert.equal(await e.queue.prev(), false);
  assert.deepEqual(states, ['paused']);
});

test('devices and stages describe the null output', async () => {
  const e = createNullEngine();
  assert.equal((await e.devices())[0].kind, 'none');
  assert.equal(e.stages()[0].bitPerfect, false);
});
