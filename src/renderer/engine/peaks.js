/* The waveform the face's scrubber draws: min/max pairs from a cheap whole-file pass in
   the decode service, fetched once per track and kept for the session. */

/** @typedef {import('../../contracts/library.js').Track} Track */

/**
 * @param {(t: Track) => Promise<any>} source
 * @param {{peaks: (req: object, buckets: number) => Promise<number[] | null>}} client
 */
export function createPeaks(source, client) {
  /** @type {Map<string, Float32Array | null>} */
  const all = new Map();
  return {
    /** @param {Track} t */
    async fetch(t) {
      if (all.has(t.id)) return;
      all.set(t.id, null);
      const src = await source(t).catch(() => null);
      const p = src ? await client.peaks(src, 480) : null;
      if (p) all.set(t.id, Float32Array.from(p));
    },
    /** @param {Track | null} t */
    of: (t) => (t ? all.get(t.id) || null : null),
  };
}
