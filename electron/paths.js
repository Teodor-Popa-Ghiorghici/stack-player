/* Where things live on disk. FROZEN: the app name decides userData, and userData
   holds every setting and the library database. STACK_USER_DATA is for tests. */
import { app } from 'electron';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_NAME = 'The Stack';
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function setupPaths() {
  app.setName(APP_NAME);
  app.setPath('userData', process.env.STACK_USER_DATA || join(app.getPath('appData'), APP_NAME));
}

export const userData = () => app.getPath('userData');
export const logDir = () => join(userData(), 'logs');
export const settingsFile = () => join(userData(), 'settings.json');
export const windowFile = () => join(userData(), 'window.json');
