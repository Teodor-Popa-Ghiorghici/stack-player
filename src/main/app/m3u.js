/* Reads .m3u / .m3u8 playlists: relative entries are relative to the playlist's folder,
   #EXTINF gives a title and duration, URLs are skipped (the app is offline). */
import { isAbsolute, resolve, normalize } from 'node:path';

/** @typedef {{path: string, title?: string, duration?: number}} M3uEntry */

/** @param {string} text @param {string} baseDir @returns {M3uEntry[]} */
export function parseM3u(text, baseDir) {
  /** @type {M3uEntry[]} */
  const out = [];
  /** @type {{title?: string, duration?: number}} */
  let info = {};
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^#EXTINF:\s*(-?\d+(?:\.\d+)?)[^,]*,(.*)$/.exec(line);
    if (m) {
      const d = Number(m[1]);
      info = { ...(d > 0 ? { duration: d } : {}), ...(m[2].trim() ? { title: m[2].trim() } : {}) };
      continue;
    }
    if (line.startsWith('#')) continue;
    if (/^[a-z][a-z0-9+.-]+:\/\//i.test(line) && !line.startsWith('file://')) {
      info = {};
      continue;
    }
    let p = line;
    if (p.startsWith('file://')) {
      try {
        p = decodeURIComponent(new URL(p).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
      } catch {
        info = {};
        continue;
      }
    }
    /* playlists written on Windows use backslashes; Linux paths cannot contain them usefully */
    if (process.platform !== 'win32') p = p.replace(/\\/g, '/');
    out.push({ path: normalize(isAbsolute(p) ? p : resolve(baseDir, p)), ...info });
    info = {};
  }
  return out;
}
