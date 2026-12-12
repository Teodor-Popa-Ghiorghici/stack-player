import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subtree, parentOf, treeMemoryMb } from './procs.mjs';

test('subtree: the root and every descendant, nothing else', () => {
  const procs = [
    { pid: 1, ppid: 0, bytes: 9 },
    { pid: 10, ppid: 1, bytes: 1 },
    { pid: 11, ppid: 10, bytes: 2 },
    { pid: 12, ppid: 10, bytes: 4 },
    { pid: 13, ppid: 12, bytes: 8 },
    { pid: 20, ppid: 1, bytes: 16 },
  ];
  assert.deepEqual(subtree(procs, 10).map((p) => p.pid).sort((a, b) => a - b), [10, 11, 12, 13]);
  assert.deepEqual(subtree(procs, 99), []);
});

test('parentOf reads the stat line even when the command name has spaces and brackets', () => {
  assert.equal(parentOf('123 (The Stack (x) y) S 456 123 123 0 -1'), 456);
});

test('this process can be measured', () => {
  const m = treeMemoryMb(process.pid);
  assert.ok(m.processes >= 1 && m.mb > 5, JSON.stringify(m));
});
