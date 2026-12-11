/* WAV / RF64 / BW64 (fmt, data, LIST INFO, id3 chunk) and AIFF / AIFC (COMM, SSND, ID3). */
import { ascii, u16le, u32le, u16be, u32be, u64le, f80be, startsWith } from './bytes.js';
import { setField, addFormat, emptyTags, mergeMissing } from './model.js';
import { parseId3v2 } from './id3v2.js';

/** @typedef {import('./bytes.js').ByteSource} ByteSource */
/** @typedef {import('./model.js').Tags} Tags */
/** @typedef {import('./model.js').Tech} Tech */

const INFO = /** @type {Record<string, string>} */ ({
  INAM: 'TITLE', IART: 'ARTIST', IPRD: 'ALBUM', ICRD: 'DATE', IGNR: 'GENRE', ICMT: 'COMMENT',
  ITRK: 'TRACKNUMBER', IPRT: 'TRACKNUMBER', ICMS: 'COMPOSER', ISRC: 'ISRC', IPUB: 'LABEL',
});
const FMT = /** @type {Record<number, string>} */ ({ 1: 'pcm', 3: 'pcm-float', 0x55: 'mp3', 0x161: 'wma', 6: 'alaw', 7: 'mulaw' });

/** @param {ByteSource} src @param {boolean} be @param {number} o */
async function* chunks(src, be, o) {
  while (o + 8 <= src.size) {
    const h = await src.read(o, 8);
    const id = ascii(h, 0, 4);
    const size = be ? u32be(h, 4) : u32le(h, 4);
    yield { id, start: o + 8, size };
    o += 8 + size + (size & 1);
  }
}

/**
 * @param {ByteSource} src @param {Tags} t @param {{pictures?: boolean}} opt
 * @returns {Promise<Tech | null>}
 */
export async function readWav(src, t, opt) {
  const head = await src.read(0, 12);
  if (!startsWith(head, 'WAVE', 8)) return null;
  /** @type {Tech} */
  const tech = { container: 'wav', codec: 'pcm', lossless: true, duration: 0 };
  let byteRate = 0;
  let dataSize = 0;
  let ds64 = 0;
  for await (const c of chunks(src, false, 12)) {
    if (c.id === 'ds64') ds64 = u64le(await src.read(c.start, 28), 8);
    else if (c.id === 'fmt ') {
      const f = await src.read(c.start, Math.min(c.size, 40));
      let tag = u16le(f, 0);
      if (tag === 0xfffe && f.length >= 26) tag = u16le(f, 24);
      tech.codec = FMT[tag] || `wav-${tag}`;
      tech.lossless = tag === 1 || tag === 3;
      tech.channels = u16le(f, 2);
      tech.sampleRate = u32le(f, 4);
      byteRate = u32le(f, 8);
      tech.bitDepth = u16le(f, 14) || undefined;
      tech.bitrate = byteRate * 8;
    } else if (c.id === 'data') {
      /* 0 or 0xFFFFFFFF: an unfinished or streamed recording; the audio runs to the end */
      const open = c.size === 0 || c.size === 0xffffffff;
      dataSize = ds64 || (open ? src.size - c.start : Math.min(c.size, src.size - c.start));
      if (ds64 || open) break; /* not a usable chunk length: nothing after it can be found */
    } else if (c.id === 'LIST') {
      const b = await src.read(c.start, Math.min(c.size, 1 << 20));
      if (ascii(b, 0, 4) === 'INFO') {
        addFormat(t, 'riff-info');
        for (let o = 4; o + 8 <= b.length; ) {
          const id = ascii(b, o, 4);
          const n = u32le(b, o + 4);
          const key = INFO[id];
          if (key) setField(t, key, new TextDecoder('utf-8').decode(b.subarray(o + 8, o + 8 + n)));
          o += 8 + n + (n & 1);
        }
      }
    } else if (c.id === 'id3 ' || c.id === 'ID3 ') {
      const b = await src.read(c.start, c.size);
      if (startsWith(b, 'ID3')) parseId3v2(b, t, opt);
    }
  }
  if (byteRate && dataSize) tech.duration = dataSize / byteRate;
  return tech;
}

/**
 * @param {ByteSource} src @param {Tags} t @param {{pictures?: boolean}} opt
 * @returns {Promise<Tech | null>}
 */
export async function readAiff(src, t, opt) {
  const head = await src.read(0, 12);
  const kind = ascii(head, 8, 4);
  if (kind !== 'AIFF' && kind !== 'AIFC') return null;
  /** @type {Tech} */
  const tech = { container: 'aiff', codec: 'pcm', lossless: true, duration: 0 };
  /* NAME/AUTH/ANNO only fill what an ID3 chunk leaves empty */
  const text = emptyTags();
  for await (const c of chunks(src, true, 12)) {
    if (c.id === 'COMM') {
      const b = await src.read(c.start, Math.min(c.size, 64));
      tech.channels = u16be(b, 0);
      const frames = u32be(b, 2);
      tech.bitDepth = u16be(b, 6);
      tech.sampleRate = Math.round(f80be(b, 8));
      if (kind === 'AIFC' && b.length >= 22) {
        const comp = ascii(b, 18, 4);
        if (comp === 'fl32' || comp === 'FL32' || comp === 'fl64') tech.codec = 'pcm-float';
        else if (comp !== 'NONE' && comp !== 'sowt' && comp !== 'twos') (tech.codec = comp.trim().toLowerCase()), (tech.lossless = false);
      }
      if (tech.sampleRate) tech.duration = frames / tech.sampleRate;
      tech.bitrate = (tech.sampleRate || 0) * (tech.channels || 0) * (tech.bitDepth || 0);
    } else if (c.id === 'SSND' && c.size === 0) break;
    else if (c.id === 'ID3 ' || c.id === 'id3 ') {
      const b = await src.read(c.start, c.size);
      if (startsWith(b, 'ID3')) parseId3v2(b, t, opt);
    } else if (c.id === 'NAME' || c.id === 'AUTH' || c.id === 'ANNO') {
      const b = await src.read(c.start, Math.min(c.size, 4096));
      setField(text, c.id === 'NAME' ? 'TITLE' : c.id === 'AUTH' ? 'ARTIST' : 'COMMENT', ascii(b));
    }
  }
  mergeMissing(t, text);
  return tech;
}
