/* Where things live on disk. FROZEN: the app name decides userData, and userData
   holds every setting and the library database. STACK_USER_DATA is for tests. */
import { app } from 'electron';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickUserData, portableBase } from './portable.js';

export const APP_NAME = 'The Stack';
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export let portable = false;

export function setupPaths() {
  app.setName(APP_NAME);
  const base = portableBase({
    env: process.env,
    execPath: process.execPath,
    packaged: app.isPackaged,
    root: ROOT,
  });
  const r = pickUserData({
    env: process.env,
    base,
    appData: app.getPath('appData'),
    name: APP_NAME,
  });
  portable = r.portable;
  app.setPath('userData', r.dir);
  /* Chromium's own caches and crash dumps follow userData; sessionData is separate */
  app.setPath('sessionData', r.dir);
  if (r.portable) app.setPath('crashDumps', join(r.dir, 'crashes'));
}

export const userData = () => app.getPath('userData');
export const logDir = () => join(userData(), 'logs');
export const settingsFile = () => join(userData(), 'settings.json');
export const windowFile = () => join(userData(), 'window.json');
