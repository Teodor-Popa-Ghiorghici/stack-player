/* Rewrites a FLAC file's metadata: keeps STREAMINFO and the audio frames, replaces every
   other block with a Vorbis comment block, optional front-cover PICTURE, and padding.
   Pure and fast, so the 20 000-track library needs no ffmpeg run per file. */

/** @param {Uint8Array} bytes @returns {{streaminfo: Buffer, audio: Buffer, blocks: {type: number, body: Buffer}[]}} */
export function parseFlac(bytes) {
  const b = Buffer.from(bytes);
  if (b.toString('latin1', 0, 4) !== 'fLaC') throw new Error('not a FLAC file');
  let o = 4;
  /** @type {{type: number, body: Buffer}[]} */
  const blocks = [];
  for (;;) {
    const head = b[o];
    const len = b.readUIntBE(o + 1, 3);
    blocks.push({ type: head & 0x7f, body: b.subarray(o + 4, o + 4 + len) });
    o += 4 + len;
    if (head & 0x80) break;
  }
  const si = blocks.find((x) => x.type === 0);
  if (!si) throw new Error('FLAC without STREAMINFO');
  return { streaminfo: si.body, audio: b.subarray(o), blocks };
}

/** @param {number} type @param {Buffer} body @param {boolean} last */
const block = (type, body, last) => {
  const h = Buffer.alloc(4);
  h[0] = (last ? 0x80 : 0) | type;
  h.writeUIntBE(body.length, 1, 3);
  return Buffer.concat([h, body]);
};

/** @param {[string, string][]} fields */
export function vorbisComment(fields, vendor = 'stack-fixtures') {
  const parts = [vendor, ...fields.map(([k, v]) => `${k}=${v}`)].map((s) => Buffer.from(s, 'utf8'));
  const u32 = (/** @type {number} */ n) => {
    const x = Buffer.alloc(4);
    x.writeUInt32LE(n);
    return x;
  };
  return Buffer.concat([u32(parts[0].length), parts[0], u32(fields.length), ...parts.slice(1).flatMap((p) => [u32(p.length), p])]);
}

/** @param {{mime: string, data: Uint8Array, width: number, height: number}} p */
export function pictureBlock(p) {
  const u32 = (/** @type {number} */ n) => {
    const x = Buffer.alloc(4);
    x.writeUInt32BE(n);
    return x;
  };
  const mime = Buffer.from(p.mime, 'latin1');
  return Buffer.concat([u32(3), u32(mime.length), mime, u32(0), u32(p.width), u32(p.height), u32(24), u32(0), u32(p.data.length), Buffer.from(p.data)]);
}

/**
 * @param {{streaminfo: Buffer, audio: Buffer}} flac
 * @param {[string, string][]} fields
 * @param {{mime: string, data: Uint8Array, width: number, height: number}} [picture]
 */
export function writeFlac(flac, fields, picture) {
  return Buffer.concat([
    Buffer.from('fLaC', 'latin1'),
    block(0, flac.streaminfo, false),
    block(4, vorbisComment(fields), false),
    ...(picture ? [block(6, pictureBlock(picture), false)] : []),
    block(1, Buffer.alloc(64), true),
    flac.audio,
  ]);
}

/** Reads the Vorbis comments back (tests). @param {Uint8Array} bytes @returns {[string, string][]} */
export function readVorbisComments(bytes) {
  const vc = parseFlac(bytes).blocks.find((x) => x.type === 4);
  if (!vc) return [];
  const b = vc.body;
  let o = 4 + b.readUInt32LE(0);
  const n = b.readUInt32LE(o);
  o += 4;
  /** @type {[string, string][]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    const len = b.readUInt32LE(o);
    const s = b.toString('utf8', o + 4, o + 4 + len);
    const eq = s.indexOf('=');
    out.push([s.slice(0, eq), s.slice(eq + 1)]);
    o += 4 + len;
  }
  return out;
}
