/* Reads one audio file's tags from disk through a cached ByteSource: only the blocks the
   parser asks for (head, tail, the moov atom) are read, never the whole file. */
import { open, mkdir, writeFile, rename, access, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readTags, cachedSource } from '../../shared/tags/index.js';
import { toRecord } from '../../shared/library-model/record.js';

/** @typedef {import('../../shared/library-model/record.js').TrackRecord} TrackRecord */
/** @typedef {{path: string, size: number, mtime: number}} FileStat */
/** @typedef {{record: TrackRecord | null, cover: {id: string, mime: string, file: string} | null, error?: string}} ReadResult */

/**
 * @param {string} path @param {boolean} pictures
 * @param {{size: number, mtime: number}} [known] stat from the folder walk (saves a syscall)
 */
export async function readFileTags(path, pictures, known) {
  const fh = await open(path, 'r');
  try {
    const st = known ? { size: known.size, mtimeMs: known.mtime } : await fh.stat();
    const src = cachedSource(st.size, async (o, n) => {
      const b = Buffer.allocUnsafe(n);
      const { bytesRead } = await fh.read(b, 0, n, o);
      return new Uint8Array(b.buffer, b.byteOffset, bytesRead);
    });
    return { result: await readTags(src, { pictures }), size: st.size, mtime: st.mtimeMs, bytesRead: src.bytesRead() };
  } finally {
    await fh.close();
  }
}

const EXT = /** @type {Record<string, string>} */ ({ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp' });

/**
 * Stores image bytes once, named by content hash (many tracks share one cover).
 * @param {string} dir @param {Uint8Array} data @param {string} mime
 */
export async function storeCover(dir, data, mime) {
  const id = createHash('sha1').update(data).digest('hex');
  const file = join(dir, `${id}.${EXT[mime] || 'jpg'}`);
  try {
    await access(file);
  } catch {
    await mkdir(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tmp, data);
    try {
      await rename(tmp, file);
    } catch (e) {
      /* another worker stored the same cover first (Windows refuses the rename) */
      await unlink(tmp).catch(() => {});
      await access(file).catch(() => {
        throw e;
      });
    }
  }
  return { id, mime, file };
}

/**
 * @param {FileStat} f @param {string} coverDir
 * @returns {Promise<ReadResult>}
 */
export async function readOne(f, coverDir) {
  try {
    const { result, size, mtime } = await readFileTags(f.path, true, f);
    if (!result) return { record: null, cover: null, error: 'unknown format' };
    const record = toRecord({ path: f.path, size, mtime }, result.tags, result.tech);
    const pics = result.tags.pictures;
    const front = pics.find((p) => p.type === 3) || pics[0];
    /* a cover that cannot be stored never costs the track */
    const cover = front && front.data.length > 16 ? await storeCover(coverDir, front.data, front.mime).catch(() => null) : null;
    return { record, cover };
  } catch (e) {
    return { record: null, cover: null, error: String(/** @type {Error} */ (e)?.message || e) };
  }
}
