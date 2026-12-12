/* ID3v2.3 / v2.4 for the tag editor (MP3): frames the editor sets are replaced, '' removes
   them, every other frame (pictures, lyrics, comments, ReplayGain TXXX) is kept byte for
   byte. A file without a tag gets an ID3v2.4 tag. v2.2, unsynchronised or extended-header
   tags are refused (rare, and rewriting them blind could lose data). */

export const ID3 = /** @type {Record<string, string>} */ ({
  title: 'TIT2', artist: 'TPE1', album: 'TALB', albumArtist: 'TPE2', trackNo: 'TRCK',
  discNo: 'TPOS', year: 'TDRC', genre: 'TCON', composer: 'TCOM',
});

const te = new TextEncoder();
/** @param {Uint8Array} b @param {number} o */
const syncsafe = (b, o) => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
/** @param {number} n */
const toSyncsafe = (n) => [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f];

/** The tag at the start of a file: version and its total size (header included), or null. @param {Uint8Array} b */
export function id3At(b) {
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return null;
  return { major: b[3], flags: b[5], size: 10 + syncsafe(b, 6) + (b[5] & 0x10 ? 10 : 0) };
}

/**
 * A new tag for the file's first bytes. `room`: the old tag's size, so the new one can be padded
 * to the same size and written in place.
 * @param {Uint8Array} head the file's start (at least the old tag) @param {Record<string, string>} set
 * @returns {{bytes: Uint8Array, oldSize: number, inPlace: boolean}}
 */
export function editId3(head, set) {
  const at = id3At(head);
  if (at && (at.major < 3 || at.major > 4)) throw new Error(`ID3v2.${at.major} is not written`);
  if (at && at.flags & 0xc0) throw new Error('unsynchronised or extended ID3 header is not written');
  const major = at ? at.major : 4;
  const drop = new Set(Object.keys(set).map((f) => ID3[f]).filter(Boolean));
  if (major === 3 && set.year != null) drop.add('TYER');
  /** @type {Uint8Array[]} */
  const frames = [];
  if (at) {
    let o = 10;
    const end = 10 + syncsafe(head, 6);
    while (o + 10 <= end && head[o] !== 0) {
      const id = String.fromCharCode(head[o], head[o + 1], head[o + 2], head[o + 3]);
      const len = major === 4 ? syncsafe(head, o + 4) : (head[o + 4] << 24) | (head[o + 5] << 16) | (head[o + 6] << 8) | head[o + 7];
      if (len < 0 || o + 10 + len > end) break;
      if (!drop.has(id)) frames.push(head.subarray(o, o + 10 + len));
      o += 10 + len;
    }
  }
  for (const [f, v] of Object.entries(set)) {
    if (!ID3[f] || v === '') continue;
    const id = major === 3 && f === 'year' ? 'TYER' : ID3[f];
    /* encoding 3 (UTF-8) in v2.4; v2.3 has no UTF-8, so UTF-16 with a BOM */
    const text = major === 4 ? [3, ...te.encode(v)] : [1, 0xff, 0xfe, ...utf16le(v)];
    const len = text.length;
    const size = major === 4 ? toSyncsafe(len) : [(len >>> 24) & 255, (len >> 16) & 255, (len >> 8) & 255, len & 255];
    frames.push(Uint8Array.from([...id].map((c) => c.charCodeAt(0)).concat(size, [0, 0], text)));
  }
  const body = frames.reduce((s, f) => s + f.length, 0);
  const oldSize = at ? at.size : 0;
  const inPlace = at != null && !(at.flags & 0x10) && body <= oldSize - 10;
  const total = inPlace ? oldSize - 10 : body + 1024;
  const out = new Uint8Array(10 + total);
  out.set([0x49, 0x44, 0x33, major, 0, 0, ...toSyncsafe(total)]);
  let o = 10;
  for (const f of frames) out.set(f, o), (o += f.length); // prettier-ignore
  return { bytes: out, oldSize, inPlace };
}

/** @param {string} s */
function utf16le(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 255, s.charCodeAt(i) >> 8);
  return out;
}
