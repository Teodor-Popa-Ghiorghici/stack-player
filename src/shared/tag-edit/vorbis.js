/* Vorbis comments for the tag editor (FLAC): fields set by the editor replace every old
   copy of their key; '' removes the key; every other field (ReplayGain, lyrics, pictures as
   METADATA_BLOCK_PICTURE) is kept in order. */

export const VORBIS = /** @type {Record<string, string>} */ ({
  title: 'TITLE', artist: 'ARTIST', album: 'ALBUM', albumArtist: 'ALBUMARTIST', trackNo: 'TRACKNUMBER',
  discNo: 'DISCNUMBER', year: 'DATE', genre: 'GENRE', composer: 'COMPOSER',
});

const te = new TextEncoder();
const td = new TextDecoder();

/** @param {Uint8Array | null} body a VORBIS_COMMENT block body @param {Record<string, string>} set editor fields @returns {Uint8Array} */
export function editVorbis(body, set) {
  /** @type {Uint8Array} */
  let vendor = te.encode('The Stack');
  /** @type {Uint8Array[]} */
  const keep = [];
  const drop = new Set(Object.keys(set).map((f) => VORBIS[f]).filter(Boolean));
  if (body) {
    const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
    const vl = dv.getUint32(0, true);
    vendor = body.subarray(4, 4 + vl);
    let o = 4 + vl;
    const n = dv.getUint32(o, true);
    o += 4;
    for (let i = 0; i < n; i++) {
      const len = dv.getUint32(o, true);
      const f = body.subarray(o + 4, o + 4 + len);
      const key = td.decode(f).split('=')[0].toUpperCase();
      if (!drop.has(key)) keep.push(f);
      o += 4 + len;
    }
  }
  for (const [f, v] of Object.entries(set)) if (VORBIS[f] && v !== '') keep.push(te.encode(`${VORBIS[f]}=${v}`));
  const size = 8 + vendor.length + keep.reduce((s, f) => s + 4 + f.length, 0);
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  let o = 0;
  dv.setUint32(o, vendor.length, true);
  out.set(vendor, (o += 4));
  dv.setUint32((o += vendor.length), keep.length, true);
  o += 4;
  for (const f of keep) {
    dv.setUint32(o, f.length, true);
    out.set(f, o + 4);
    o += 4 + f.length;
  }
  return out;
}

/** @param {Uint8Array} body @returns {Record<string, string>} key -> first value */
export function readVorbis(body) {
  const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
  let o = 4 + dv.getUint32(0, true);
  const n = dv.getUint32(o, true);
  o += 4;
  /** @type {Record<string, string>} */
  const out = {};
  for (let i = 0; i < n; i++) {
    const len = dv.getUint32(o, true);
    const s = td.decode(body.subarray(o + 4, o + 4 + len));
    const k = s.split('=')[0].toUpperCase();
    out[k] ??= s.slice(k.length + 1);
    o += 4 + len;
  }
  return out;
}
