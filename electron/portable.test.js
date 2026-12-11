import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { pickUserData, portableBase } from './portable.js';

const base = resolve('/apps/stack');
const appData = resolve('/home/u/.config');

test('normal install uses the OS app-data folder', () => {
  const r = pickUserData({ env: {}, base, appData, name: 'The Stack', exists: () => false });
  assert.deepEqual(r, { dir: join(appData, 'The Stack'), portable: false });
});

test('a "portable" file beside the exe moves userData to ./data', () => {
  const exists = (/** @type {string} */ p) => p === join(base, 'portable');
  const r = pickUserData({ env: {}, base, appData, name: 'The Stack', exists });
  assert.deepEqual(r, { dir: join(base, 'data'), portable: true });
});

test('STACK_USER_DATA wins', () => {
  const r = pickUserData({
    env: { STACK_USER_DATA: '/t' },
    base,
    appData,
    name: 'x',
    exists: () => true,
  });
  assert.deepEqual(r, { dir: '/t', portable: false });
});

test('portable base per packaging', () => {
  const execPath = join(base, 'the-stack');
  assert.equal(portableBase({ env: {}, execPath, packaged: false, root: '/repo' }), '/repo');
  assert.equal(portableBase({ env: {}, execPath, packaged: true, root: '/repo' }), base);
  assert.equal(
    portableBase({
      env: { PORTABLE_EXECUTABLE_DIR: 'D:\\usb' },
      execPath,
      packaged: true,
      root: '',
    }),
    'D:\\usb',
  );
  const appdir = '/tmp/.mount_TheStaX';
  const env = { APPIMAGE: '/usb/The-Stack.AppImage', APPDIR: appdir };
  assert.equal(
    portableBase({ env, execPath: `${appdir}/the-stack`, packaged: true, root: '' }),
    '/usb',
  );
  /* variables leaked from another AppImage do not count */
  assert.equal(portableBase({ env, execPath, packaged: true, root: '' }), base);
});
