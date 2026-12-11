/* readTags(source): detects the container by its magic bytes and returns the tag model
   and technical info. Reads only headers and trailers through the ByteSource. */
import { startsWith, ascii } from './bytes.js';
import { emptyTags, mergeMissing } from './model.js';
import { id3v2Length, parseId3v2, parseId3v1 } from './id3v2.js';
import { readApe } from './apev2.js';
import { readMpeg } from './mpeg.js';
import { readFlac } from './flac.js';
import { readOgg } from './ogg.js';
import { readMp4, isMp4 } from './mp4.js';
import { readWav, readAiff } from './riff.js';
import { readWavPack, readMonkeys } from './wavpack.js';

export { memorySource, cachedSource } from './bytes.js';
export { emptyTags } from './model.js';

/** @typedef {import('./bytes.js').ByteSource} ByteSource */
/** @typedef {import('./model.js').Tags} Tags */
/** @typedef {import('./model.js').Tech} Tech */
/** @typedef {{pictures?: boolean}} ReadOptions  pictures: also return embedded images */

/** Extensions the scanner offers to readTags. */
export const AUDIO_EXTENSIONS = [
  'mp3', 'mp2', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'm4b', 'mp4', 'alac', 'aac',
  'wav', 'wave', 'aif', 'aiff', 'aifc', 'wv', 'ape',
];

/**
 * @param {ByteSource} src
 * @param {ReadOptions} [opt]
 * @returns {Promise<{tags: Tags, tech: Tech} | null>} null when the format is unknown
 */
export async function readTags(src, opt = {}) {
  try {
    return await read(src, opt);
  } catch {
    /* corrupt beyond what the readers tolerate: the scanner counts it as unreadable */
    return null;
  }
}

/** Runs one tag block's parser; a broken block never hides the stream info or other tags. */
/** @param {() => unknown} fn */
async function guard(fn) {
  try {
    await fn();
  } catch {
    /* ignored on purpose */
  }
}

/** @param {ByteSource} src @param {ReadOptions} opt */
async function read(src, opt) {
  const tags = emptyTags();
  let start = 0;
  /* ID3v2 may precede MPEG, FLAC and (badly written) other streams; sometimes twice */
  for (let i = 0; i < 3; i++) {
    const h = await src.read(start, 10);
    const len = id3v2Length(h);
    if (!len) break;
    const block = await src.read(start, len);
    await guard(() => parseId3v2(block, tags, opt));
    start += len;
  }
  let head = await src.read(start, 64);
  /* zero padding after a tag that understates its size */
  if (start && head[0] === 0) {
    const win = await src.read(start, 4096);
    const nz = win.findIndex((x) => x !== 0);
    if (nz > 0) (start += nz), (head = await src.read(start, 64));
  }
  /** @type {Tech | null} */
  let tech = null;
  if (startsWith(head, 'fLaC')) tech = await readFlac(src, start, tags, opt);
  else if (startsWith(head, 'OggS')) tech = await readOgg(src, start, tags, opt);
  else if (/^(RIFF|RF64|BW64)$/.test(ascii(head, 0, 4))) tech = await readWav(src, tags, opt);
  else if (startsWith(head, 'FORM')) tech = await readAiff(src, tags, opt);
  else if (isMp4(head)) tech = await readMp4(src, tags, opt);
  else {
    const tail = await trailing(src, opt);
    if (startsWith(head, 'wvpk')) tech = await readWavPack(src, tail.end);
    else if (startsWith(head, 'MAC ')) tech = await readMonkeys(src, tail.end);
    else tech = await readMpeg(src, start, tail.end);
    for (const t of tail.tags) mergeMissing(tags, t);
  }
  if (!tech) return null;
  return { tags, tech };
}

/** APEv2 and ID3v1 at the end of MPEG, WavPack and Monkey's files. */
/** @param {ByteSource} src @param {ReadOptions} opt */
async function trailing(src, opt) {
  let end = src.size;
  /** @type {Tags[]} */
  const found = [];
  const v1 = src.size >= 128 ? parseId3v1(await src.read(src.size - 128, 128)) : null;
  if (v1) end -= 128;
  const ape = await readApe(src, end, opt).catch(() => null);
  if (ape) (end = ape.start), found.push(ape.tags);
  if (v1) found.push(v1);
  return { end, tags: found };
}
