/* The few app settings the main process needs before the renderer exists (window
   frame, media keys, tray). Read straight from settings.json; the renderer stays the
   owner and pushes changes over IPC (stack:shell:prefs). */
import { readSettingsFile } from '../settings/store.js';
import { migrateArea } from '../../shared/settings/migrate.js';
import appSchema, { APP_CHOICES } from '../../shared/settings/schema/app.js';

/** @typedef {{frame: 'native' | 'frameless', closeToTray: boolean, mediaKeys: 'os' | 'global' | 'off', openWhileRunning: 'enqueue' | 'play'}} ShellPrefs */

/** @param {string} settingsFile @returns {ShellPrefs} */
export function readShellPrefs(settingsFile) {
  return cleanPrefs(migrateArea(appSchema, readSettingsFile(settingsFile).app).values);
}

/** Validates untrusted values (from a file or the renderer). @param {any} v @returns {ShellPrefs} */
export function cleanPrefs(v) {
  /** @param {keyof typeof APP_CHOICES} k */
  const pick = (k) => {
    const d = /** @type {any} */ (appSchema.defaults)[k];
    return APP_CHOICES[k].includes(v?.[k]) ? v[k] : d;
  };
  return {
    frame: pick('frame'),
    mediaKeys: pick('mediaKeys'),
    openWhileRunning: pick('openWhileRunning'),
    closeToTray: v?.closeToTray === true,
  };
}
