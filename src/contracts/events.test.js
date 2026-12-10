import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBus } from './events.js';

test('on, emit, off', () => {
  const bus = createBus();
  const got = [];
  const off = bus.on('a', (p) => got.push(p));
  bus.emit('a', 1);
  off();
  bus.emit('a', 2);
  assert.deepEqual(got, [1]);
  assert.equal(bus.count(), 0);
});

test('once fires once', () => {
  const bus = createBus();
  let n = 0;
  bus.once('x', () => n++);
  bus.emit('x', null);
  bus.emit('x', null);
  assert.equal(n, 1);
});

test('a throwing listener does not stop the others', () => {
  const errs = [];
  const bus = createBus({ onError: (e, name) => errs.push(name) });
  let ok = false;
  bus.on('e', () => {
    throw new Error('boom');
  });
  bus.on('e', () => (ok = true));
  bus.emit('e', 0);
  assert.ok(ok);
  assert.deepEqual(errs, ['e']);
});
