/* Paths in the library are stored with forward slashes on every system, so the same
   code walks "C:/Music/x.flac" and "/home/me/Music/x.flac". */

/** @param {string} p */
export const toSlash = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '') || '/';
/** @param {string} p */
export const folderOf = (p) => {
  const i = toSlash(p).lastIndexOf('/');
  return i <= 0 ? '/' : toSlash(p).slice(0, i);
};
/** @param {string} p */
export const nameOf = (p) => toSlash(p).slice(toSlash(p).lastIndexOf('/') + 1);
/** @param {string} p lower-case extension without the dot */
export const extOf = (p) => {
  const n = nameOf(p);
  const i = n.lastIndexOf('.');
  return i > 0 ? n.slice(i + 1).toLowerCase() : '';
};
/** @param {string} p */
export const stem = (p) => {
  const n = nameOf(p);
  const i = n.lastIndexOf('.');
  return i > 0 ? n.slice(0, i) : n;
};
/** Is `p` inside folder `root` (or equal)? Case-insensitive on Windows-style paths. */
/** @param {string} p @param {string} root */
export function isUnder(p, root) {
  const a = toSlash(p);
  const b = toSlash(root);
  const win = /^[A-Za-z]:/.test(b);
  const [x, y] = win ? [a.toLowerCase(), b.toLowerCase()] : [a, b];
  return x === y || x.startsWith(y === '/' ? '/' : y + '/');
}
/** Folder chain from a root down to `folder`, both included. @param {string} folder @param {string} root */
export function folderChain(folder, root) {
  const r = toSlash(root);
  const f = toSlash(folder);
  if (!isUnder(f, r)) return [];
  const rest = f.slice(r.length).split('/').filter(Boolean);
  const out = [r];
  for (const part of rest) out.push(`${out[out.length - 1] === '/' ? '' : out[out.length - 1]}/${part}`);
  return out;
}
