/* Pure URL -> file mapping for stack://app/. No electron import, so it can be
   unit-tested under plain Node (resolve.test.js). */
import { join, normalize, sep } from 'node:path';

export const SCHEME = 'stack';
export const HOST = 'app';
export const ORIGIN = `${SCHEME}://${HOST}`;
export const ENTRY = `${ORIGIN}/src/renderer/index.html`;

/* Only these top-level folders are ever served. electron/, node_modules/, docs/,
   tools/, fixtures/ and the repo root stay unreachable from the renderer. */
const SERVED = new Set(['src', 'locales', 'themes']);

/**
 * Maps a request URL to an absolute file under root, or null when it is outside
 * the served set or tries to escape the root.
 * @param {string} rawUrl
 * @param {string} root absolute path of the app root
 * @returns {string | null}
 */
export function resolveRequest(rawUrl, root) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  if (u.protocol !== `${SCHEME}:` || u.hostname !== HOST) return null;
  let rel;
  try {
    rel = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  if (rel.includes('\0')) return null;
  rel = rel.replace(/^\/+/, '');
  if (!rel) return null;
  const base = normalize(root);
  const full = normalize(join(base, rel));
  if (!full.startsWith(base + sep)) return null;
  const top = full.slice(base.length + 1).split(sep)[0];
  /* main-process code under src/main/ is Node-only and never served */
  if (full.startsWith(join(base, 'src', 'main') + sep)) return null;
  return SERVED.has(top) ? full : null;
}
