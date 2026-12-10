/* Offline always: the app makes no network request. Everything that is not the app's
   own origin (or an in-memory data:/blob: URL) is cancelled before it leaves. */
import { session } from 'electron';
import { log } from './log.js';
import { SCHEME } from './resolve.js';

const LOCAL = new RegExp(`^(${SCHEME}|data|blob|devtools|chrome-extension):`);

/** True when a URL may be loaded. Exported for tests. @param {string} url */
export const isLocalUrl = (url) => LOCAL.test(url);

/** @param {Electron.App} app */
export function applyOfflineSwitches(app) {
  /* without this, Chromium on Windows probes wpad:80 for proxy auto-discovery */
  app.commandLine.appendSwitch('no-proxy-server');
  app.commandLine.appendSwitch('disable-background-networking');
  app.commandLine.appendSwitch('disable-component-update');
  app.commandLine.appendSwitch('disable-domain-reliability');
  /* play without a click-first gate */
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
}

export function lockDownSession() {
  const s = session.defaultSession;
  s.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, cb) => {
    if (isLocalUrl(details.url)) return cb({});
    log('warn', 'main', 'blocked outbound request', { url: details.url });
    cb({ cancel: true });
  });
  /* every permission (camera, mic, geolocation, notifications ...) is refused */
  s.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  s.setPermissionCheckHandler(() => false);
  /* spellcheck:false on the window is not enough: Chromium still downloads a dictionary */
  s.setSpellCheckerEnabled(false);
  s.setSpellCheckerLanguages([]);
}
