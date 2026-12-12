/* Rewrites a file's tag region (FLAC metadata blocks, an MP3's ID3v2 tag) and nothing else:
   the audio bytes after it are untouched. In place when the new tag fits the old one's room,
   else through a temporary sibling and a rename, so an interrupted write never leaves half
   a file. Each write returns the old region's bytes for undo. */
import { open, readFile, writeFile, rename, stat, utimes } from 'node:fs/promises';
import { readBlocks } from '../scan-r128/flac-tags.js';
import { editVorbis } from '../../../shared/tag-edit/vorbis.js';
import { editId3, id3At } from '../../../shared/tag-edit/id3.js';

/** @typedef {{old: Buffer, newSize: number, inPlace: boolean}} Written */

/** The tag region to write for this file. @param {Buffer} b @param {'flac' | 'mp3'} fmt @param {Record<string, string>} set */
export function newRegion(b, fmt, set) {
  if (fmt === 'mp3') {
    const r = editId3(b, set);
    return { bytes: Buffer.from(r.bytes), oldSize: r.oldSize, inPlace: r.inPlace };
  }
  const { blocks, audioAt } = readBlocks(b);
  const vc = blocks.find((x) => x.type === 4);
  const comment = Buffer.from(editVorbis(vc ? vc.body : null, set));
  const rest = blocks.filter((x) => x.type !== 4 && x.type !== 1);
  const list = [rest[0], { type: 4, body: comment }, ...rest.slice(1)];
  const used = 4 + list.reduce((n, x) => n + 4 + x.body.length, 0);
  const pad = audioAt - used - 4;
  const inPlace = pad >= 0;
  list.push({ type: 1, body: Buffer.alloc(inPlace ? pad : 4096) });
  /** @type {Buffer[]} */
  const parts = [Buffer.from('fLaC', 'latin1')];
  list.forEach((x, i) => {
    const h = Buffer.alloc(4);
    h[0] = (i === list.length - 1 ? 0x80 : 0) | x.type;
    h.writeUIntBE(x.body.length, 1, 3);
    parts.push(h, x.body);
  });
  return { bytes: Buffer.concat(parts), oldSize: audioAt, inPlace };
}

/** @param {string} path @returns {Promise<Buffer>} the file's start: its whole tag region */
async function head(path) {
  const fh = await open(path, 'r');
  try {
    const b = Buffer.alloc(1 << 20);
    const { bytesRead } = await fh.read(b, 0, b.length, 0);
    const out = b.subarray(0, bytesRead);
    const id3 = id3At(out);
    if (id3 && id3.size <= out.length) return out;
    if (!id3 && out.toString('latin1', 0, 4) !== 'fLaC') return out;
    try {
      if (!id3) readBlocks(out);
      else throw new Error('more');
      return out;
    } catch {
      return readFile(path);
    }
  } finally {
    await fh.close();
  }
}

/** Replaces the first `oldSize` bytes of the file with `bytes`. @param {string} path @param {Buffer} bytes @param {number} oldSize @param {boolean} inPlace */
export async function replaceRegion(path, bytes, oldSize, inPlace) {
  if (inPlace && bytes.length === oldSize) {
    const fh = await open(path, 'r+');
    try {
      await fh.write(bytes, 0, bytes.length, 0);
    } finally {
      await fh.close();
    }
    return;
  }
  const all = await readFile(path);
  const st = await stat(path);
  const tmp = `${path}.stack-tmp`;
  await writeFile(tmp, Buffer.concat([bytes, all.subarray(oldSize)]));
  await utimes(tmp, st.atime, new Date());
  await rename(tmp, path);
}

/** @param {string} path @param {'flac' | 'mp3'} fmt @param {Record<string, string>} set @returns {Promise<Written>} */
export async function writeTags(path, fmt, set) {
  const b = await head(path);
  const r = newRegion(b, fmt, set);
  const old = Buffer.from(b.subarray(0, r.oldSize));
  await replaceRegion(path, r.bytes, r.oldSize, r.inPlace);
  return { old, newSize: r.bytes.length, inPlace: r.inPlace };
}
