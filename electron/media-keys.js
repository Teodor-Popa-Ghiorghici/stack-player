/* Global media keys ('global' mode): the app grabs the keys even when another player
   holds the OS media session. In 'os' mode Chromium's media session handles them
   (MPRIS on Linux, the media overlay on Windows) and nothing is registered here. */
import { globalShortcut } from 'electron';
import { log } from './log.js';

const KEYS = /** @type {const} */ ({
  MediaPlayPause: 'toggle',
  MediaNextTrack: 'next',
  MediaPreviousTrack: 'prev',
  MediaStop: 'stop',
});

let on = false;

/** @param {boolean} want @param {(action: string) => void} send */
export function setGlobalMediaKeys(want, send) {
  if (want === on) return;
  on = want;
  for (const [key, action] of Object.entries(KEYS)) {
    if (!want) {
      if (globalShortcut.isRegistered(key)) globalShortcut.unregister(key);
      continue;
    }
    const ok = globalShortcut.register(key, () => send(action));
    if (!ok) log('warn', 'main', 'media key taken by another app', { key });
  }
}

/* both handlers firing would toggle twice; must run before 'ready' */
/** @param {Electron.App} app @param {'os' | 'global' | 'off'} mode */
export function mediaKeySwitches(app, mode) {
  if (mode !== 'os') app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling');
}
