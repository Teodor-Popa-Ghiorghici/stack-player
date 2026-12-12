/* Writing measured ReplayGain into a FLAC file, only when the user asks (r128Write). Every
   metadata block is kept; the Vorbis comment loses its old REPLAYGAIN_* fields and gains
   the new ones. When the padding after it can absorb the change only the metadata is
   rewritten in place; otherwise the file is written to a temporary sibling and renamed, so
   an interrupted write never leaves a half file. Other formats are not written (yet). */
import { open, readFile, writeFile, rename, stat, utimes } from 'node:fs/promises';

const RG_KEY = /^REPLAYGAIN_(TRACK|ALBUM)_(GAIN|PEAK)$/i;

/**
 * @typedef {{trackGain: number, trackPeak: number, albumGain?: number | null, albumPeak?: number | null}} Gain
 * @typedef {{type: number, body: Buffer}} Block
 */

/** @param {Gain} g @returns {string[]} */
export const rgFields = (g) => [
  `REPLAYGAIN_TRACK_GAIN=${g.trackGain >= 0 ? '+' : ''}${g.trackGain.toFixed(2)} dB`,
  `REPLAYGAIN_TRACK_PEAK=${g.trackPeak.toFixed(6)}`,
  ...(g.albumGain != null ? [`REPLAYGAIN_ALBUM_GAIN=${g.albumGain >= 0 ? '+' : ''}${g.albumGain.toFixed(2)} dB`] : []),
  ...(g.albumPeak != null ? [`REPLAYGAIN_ALBUM_PEAK=${g.albumPeak.toFixed(6)}`] : []),
];

/** @param {Buffer} b @returns {{blocks: Block[], audioAt: number}} */
export function readBlocks(b) {
  if (b.toString('latin1', 0, 4) !== 'fLaC') throw new Error('not a FLAC file');
  let o = 4;
  /** @type {Block[]} */
  const blocks = [];
  for (;;) {
    if (o + 4 > b.length) throw new Error('truncated FLAC metadata');
    const head = b[o];
    const len = b.readUIntBE(o + 1, 3);
    if (o + 4 + len > b.length) throw new Error('truncated FLAC metadata');
    blocks.push({ type: head & 0x7f, body: b.subarray(o + 4, o + 4 + len) });
    o += 4 + len;
    if (head & 0x80) break;
  }
  return { blocks, audioAt: o };
}

/** @param {Buffer | null} body @param {string[]} add @returns {Buffer} */
export function editComment(body, add) {
  /** @type {Buffer} */
  let vendor = Buffer.from('The Stack', 'utf8');
  /** @type {Buffer[]} */
  let keep = [];
  if (body) {
    const vl = body.readUInt32LE(0);
    vendor = body.subarray(4, 4 + vl);
    let o = 4 + vl;
    const n = body.readUInt32LE(o);
    o += 4;
    for (let i = 0; i < n; i++) {
      const len = body.readUInt32LE(o);
      const f = body.subarray(o + 4, o + 4 + len);
      const key = f.toString('utf8').split('=')[0];
      if (!RG_KEY.test(key)) keep.push(f);
      o += 4 + len;
    }
  }
  const fields = [...keep, ...add.map((s) => Buffer.from(s, 'utf8'))];
  const u32 = (/** @type {number} */ n) => {
    const x = Buffer.alloc(4);
    x.writeUInt32LE(n);
    return x;
  };
  return Buffer.concat([u32(vendor.length), vendor, u32(fields.length), ...fields.flatMap((f) => [u32(f.length), f])]);
}

/** New metadata for the same audio: the comment edited, padding grown or shrunk to keep the size when it can. @param {Block[]} blocks @param {string[]} add @param {number} size the old metadata's size */
export function newMetadata(blocks, add, size) {
  const vc = blocks.find((x) => x.type === 4);
  const comment = editComment(vc ? vc.body : null, add);
  const rest = blocks.filter((x) => x.type !== 4 && x.type !== 1);
  const list = [rest[0], { type: 4, body: comment }, ...rest.slice(1)];
  const used = 4 + list.reduce((n, x) => n + 4 + x.body.length, 0);
  /* same size: fill the gap with padding (a padding block needs 4 header bytes) */
  const pad = size - used - 4;
  const fits = pad >= 0;
  list.push({ type: 1, body: Buffer.alloc(fits ? pad : 1024) });
  /** @type {Buffer[]} */
  const parts = [Buffer.from('fLaC', 'latin1')];
  list.forEach((x, i) => {
    const h = Buffer.alloc(4);
    h[0] = (i === list.length - 1 ? 0x80 : 0) | x.type;
    h.writeUIntBE(x.body.length, 1, 3);
    parts.push(h, x.body);
  });
  return { bytes: Buffer.concat(parts), inPlace: fits };
}

/** @param {string} path @param {Gain} g @returns {Promise<'in-place' | 'rewritten'>} */
export async function writeFlacGain(path, g) {
  const head = Buffer.alloc(1 << 20);
  const fh = await open(path, 'r+');
  try {
    const { bytesRead } = await fh.read(head, 0, head.length, 0);
    let b = head.subarray(0, bytesRead);
    let parsed;
    try {
      parsed = readBlocks(b);
    } catch {
      /* metadata over 1 MB (big pictures): read it all */
      b = await readFile(path);
      parsed = readBlocks(b);
    }
    const meta = newMetadata(parsed.blocks, rgFields(g), parsed.audioAt);
    if (meta.inPlace) {
      await fh.write(meta.bytes, 0, meta.bytes.length, 0);
      return 'in-place';
    }
  } finally {
    await fh.close();
  }
  const all = await readFile(path);
  const { blocks, audioAt } = readBlocks(all);
  const meta = newMetadata(blocks, rgFields(g), audioAt);
  const tmp = `${path}.stack-tmp`;
  const st = await stat(path);
  await writeFile(tmp, Buffer.concat([meta.bytes, all.subarray(audioAt)]));
  await utimes(tmp, st.atime, new Date());
  await rename(tmp, path);
  return 'rewritten';
}
