/* .m3u8 (UTF-8 M3U) read and write. Paths are written relative to the playlist's own
   folder whenever they can be, so a music folder and its playlists can move together
   (another drive, another computer, Windows to Linux). Pure: paths are strings, with
   Windows ones recognised by their drive letter or UNC prefix. */

/** @typedef {{path: string, title?: string, artist?: string, duration?: number}} Entry */

/** @param {string} p */
const isWin = (p) => /^[A-Za-z]:[\\/]/.test(p) || /^[\\/]{2}[^\\/]/.test(p);
/** @param {string} p */
const isAbs = (p) => isWin(p) || p.startsWith('/') || p.startsWith('\\');

/** Forward slashes, no `.` or `..` segments, no trailing slash. @param {string} p */
export function normalize(p) {
  const s = p.replace(/\\/g, '/');
  const unc = s.startsWith('//') && !s.startsWith('///');
  const lead = unc ? '//' : s.startsWith('/') ? '/' : '';
  /** @type {string[]} */
  const out = [];
  for (const seg of s.slice(lead.length).split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (out.length && out[out.length - 1] !== '..' && !/^[A-Za-z]:$/.test(out[out.length - 1])) out.pop();
      else if (!lead && !/^[A-Za-z]:$/.test(out[0] || '')) out.push('..');
      continue;
    }
    out.push(seg);
  }
  return lead + out.join('/');
}

/** @param {string} p */
const segs = (p) => {
  const n = normalize(p);
  return n.split('/').filter((x, i) => x || i < (n.startsWith('//') ? 2 : 1));
};

/** A path from the playlist's folder to a file, or the file's absolute path when no
 * relative one exists (another drive). @param {string} dir @param {string} file */
export function relative(dir, file) {
  const a = segs(dir);
  const b = segs(file);
  const win = isWin(dir) || isWin(file);
  const same = (/** @type {string} */ x, /** @type {string} */ y) => (win ? x.toLowerCase() === y.toLowerCase() : x === y);
  /* the root (drive letter, UNC server and share, or '/') must match */
  const rootLen = normalize(file).startsWith('//') ? 4 : 1;
  for (let i = 0; i < rootLen; i++) if (a[i] === undefined || b[i] === undefined || !same(a[i], b[i])) return normalize(file);
  let i = 0;
  while (i < a.length && i < b.length - 1 && same(a[i], b[i])) i++;
  return [...Array(a.length - i).fill('..'), ...b.slice(i)].join('/');
}

/** @param {string} line @param {string} dir */
function resolveLine(line, dir) {
  let p = line;
  if (/^file:\/\//i.test(p)) {
    try {
      p = decodeURIComponent(p.replace(/^file:\/\/(localhost)?/i, ''));
    } catch {
      return null;
    }
    if (/^\/[A-Za-z]:\//.test(p)) p = p.slice(1);
  } else if (/^[a-z][a-z0-9+.-]+:\/\//i.test(p)) return null; /* a stream URL: never fetched, not imported */
  return isAbs(p) ? normalize(p) : normalize(`${dir.replace(/[\\/]+$/, '')}/${p}`);
}

/**
 * @param {string} text the file's contents (a BOM and CRLF are fine)
 * @param {string} dir the folder the playlist file is in, to resolve relative entries
 * @returns {{entries: Entry[], name: string | null, skipped: number}}
 */
export function parse(text, dir) {
  /** @type {Entry[]} */
  const entries = [];
  /** @type {{title?: string, artist?: string, duration?: number}} */
  let info = {};
  /** @type {string | null} */
  let name = null;
  let skipped = 0;
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const m = /^#EXTINF:\s*(-?[\d.]+)[^,]*,(.*)$/i.exec(line);
      if (m) {
        const d = Number(m[1]);
        const rest = m[2].trim();
        const dash = rest.indexOf(' - ');
        info = { ...(d > 0 ? { duration: d } : {}), ...(dash > 0 ? { artist: rest.slice(0, dash), title: rest.slice(dash + 3) } : rest ? { title: rest } : {}) };
      }
      const pl = /^#PLAYLIST:\s*(.+)$/i.exec(line);
      if (pl) name = pl[1].trim();
      continue;
    }
    const path = resolveLine(line, dir);
    if (path) entries.push({ path, ...info });
    else skipped++;
    info = {};
  }
  return { entries, name, skipped };
}

/**
 * @param {Entry[]} entries absolute paths (any slash style)
 * @param {string} dir the folder the playlist file will be in
 * @param {{name?: string}} [o]
 * @returns {string} UTF-8 text without a BOM; backslashes and CRLF for a Windows folder
 */
export function build(entries, dir, o = {}) {
  const win = isWin(dir);
  const nl = win ? '\r\n' : '\n';
  const lines = ['#EXTM3U'];
  if (o.name) lines.push(`#PLAYLIST:${o.name.replace(/[\r\n]+/g, ' ')}`);
  for (const e of entries) {
    const who = [e.artist, e.title].filter(Boolean).join(' - ').replace(/[\r\n]+/g, ' ');
    lines.push(`#EXTINF:${Math.round(e.duration || -1)},${who}`);
    const rel = relative(dir, e.path);
    lines.push(win ? rel.replace(/\//g, '\\') : rel);
  }
  return lines.join(nl) + nl;
}
