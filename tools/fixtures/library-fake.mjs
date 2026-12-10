/* Deterministic, invented library data for FakeLibrary and UI work. No real artists. */

/** Small seeded PRNG (mulberry32), so every run makes the same library. @param {number} seed */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const A = ['Amber', 'Cobalt', 'Velvet', 'Quiet', 'Paper', 'Neon', 'Hollow', 'Silver', 'Copper', 'Ăstra', 'Nordlys', 'Kōri'];
const B = ['Rivers', 'Engines', 'Orchard', 'Signal', 'Harbour', 'Static', 'Lanterns', 'Tides', 'Machines', 'Gardens'];
const W = ['Night', 'Glass', 'Morning', 'Wire', 'Echo', 'Salt', 'Ember', 'North', 'Drift', 'Small', 'Long', 'Blue', 'Home', 'Stone', 'Light'];
const CODECS = [
  { codec: 'flac', sampleRate: 44100, bitDepth: 16 },
  { codec: 'flac', sampleRate: 96000, bitDepth: 24 },
  { codec: 'mp3', sampleRate: 44100 },
  { codec: 'opus', sampleRate: 48000 },
  { codec: 'alac', sampleRate: 48000, bitDepth: 24 },
];

/** @param {number} [trackCount] @param {number} [seed] */
export function makeFakeLibraryData(trackCount = 600, seed = 1) {
  const r = rng(seed);
  const pick = (/** @type {any[]} */ l) => l[Math.floor(r() * l.length)];
  const title = (/** @type {number} */ n) => Array.from({ length: n }, () => pick(W)).join(' ');
  const tracks = [];
  let id = 0;
  while (tracks.length < trackCount) {
    const artist = `${pick(A)} ${pick(B)}`;
    const albums = 1 + Math.floor(r() * 3);
    for (let al = 0; al < albums && tracks.length < trackCount; al++) {
      const album = title(1 + Math.floor(r() * 3));
      const year = 1970 + Math.floor(r() * 56);
      const fmt = pick(CODECS);
      const n = 6 + Math.floor(r() * 9);
      for (let t = 1; t <= n && tracks.length < trackCount; t++) {
        id++;
        tracks.push({
          id: `t${String(id).padStart(6, '0')}`,
          path: `/music/${artist}/${year} - ${album}/${String(t).padStart(2, '0')} ${title(2)}.${fmt.codec === 'alac' ? 'm4a' : fmt.codec}`,
          title: title(1 + Math.floor(r() * 4)),
          artist,
          album,
          trackNo: t,
          discNo: 1,
          year,
          genre: pick(['Ambient', 'Rock', 'Jazz', 'Electronic', 'Folk', 'Classical']),
          duration: Math.round((90 + r() * 420) * 1000) / 1000,
          channels: 2,
          ...fmt,
        });
      }
    }
  }
  return { version: 1, tracks };
}
