/* Pure: turns a command line into the paths to open and how. Chromium, Electron and
   Playwright add their own switches (and, unpackaged, the app folder), so anything
   that starts with "-" and is not ours is dropped. Kept free of Electron imports so
   it runs under plain node --test. */
import { isAbsolute, resolve, normalize } from 'node:path';

/** @typedef {'play' | 'enqueue' | 'default'} OpenMode */
/** @typedef {{paths: string[], mode: OpenMode}} OpenRequest */

/**
 * @param {string[]} argv          process.argv or a second instance's argv
 * @param {{cwd: string, appRoot?: string}} o  appRoot: dropped when present (unpackaged runs)
 * @returns {OpenRequest}
 */
export function parseArgs(argv, { cwd, appRoot }) {
  /** @type {OpenMode} */
  let mode = 'default';
  /** @type {string[]} */
  const paths = [];
  const root = appRoot ? normalize(appRoot) : null;
  for (const a of argv.slice(1)) {
    if (a === '--enqueue') mode = 'enqueue';
    else if (a === '--play') mode = 'play';
    else if (!a || a.startsWith('-')) continue;
    else {
      const p = normalize(isAbsolute(a) ? a : resolve(cwd, fromFileUrl(a)));
      if (root && (p === root || p === root + '/' || p === root + '\\')) continue;
      if (!paths.includes(p)) paths.push(p);
    }
  }
  return { paths, mode };
}

/* some file managers pass file:// URIs (Linux %U) */
/** @param {string} a */
function fromFileUrl(a) {
  if (!a.startsWith('file://')) return a;
  try {
    return decodeURIComponent(new URL(a).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  } catch {
    return a;
  }
}
