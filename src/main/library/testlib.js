/* Writes a generated library of tiny tagged files (testkit builders, no real music) for
   tests, the e2e speed checks and manual runs: `node src/main/library/testlib.js <dir> <n>`. */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mp3, flac, id3v2, txt, apic } from '../../shared/tags/testkit.js';
import { ogg, mp4 } from '../../shared/tags/testkit-more.js';

const WORDS = ['Night', 'Café', 'Río', 'Blue', 'Straße', '夜明け', 'サクラ', '사랑', 'Ölmez', 'Echo', 'Glass', 'Żółw', 'Mirror', 'Señal', 'Drift'];
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(24).fill(7)]);

/** @param {number} i */
const word = (i) => WORDS[i % WORDS.length];

/**
 * @param {string} dir @param {number} n tracks (albums of 10, artists of 5 albums)
 * @returns {Promise<{files: string[]}>}
 */
export async function makeLibrary(dir, n) {
  /** @type {string[]} */
  const files = [];
  for (let i = 0; i < n; i += 10) {
    const al = i / 10;
    const artist = `${word(Math.floor(al / 5) * 7)} ${word(Math.floor(al / 5))} ${Math.floor(al / 5)}`;
    const album = `${word(al * 3)} ${word(al)} Vol ${al}`;
    const folder = join(dir, `Artist ${Math.floor(al / 5)}`, `Album ${al}`);
    await mkdir(folder, { recursive: true });
    if (al % 3 === 0) await writeFile(join(folder, 'cover.png'), PNG.map((x, k) => (k > 8 ? (x + al) & 255 : x)));
    const writes = [];
    for (let k = 0; k < Math.min(10, n - i); k++) {
      const no = k + 1;
      const title = `${word(i + k)} ${word(i * 3 + k)} ${i + k}`;
      const kind = (i + k) % 4;
      const tags = { TITLE: title, ARTIST: artist, ALBUM: album, TRACKNUMBER: `${no}/10`, DATE: String(1970 + (al % 50)), GENRE: word(al) };
      let b, ext;
      if (kind === 0) {
        const frames = /** @type {Array<[string, Uint8Array]>} */ ([['TIT2', txt(title)], ['TPE1', txt(artist)], ['TALB', txt(album)], ['TRCK', txt(`${no}/10`)], ['TDRC', txt(tags.DATE)]]);
        if (al % 3 === 1) frames.push(['APIC', apic('image/png', PNG.map((x, j) => (j > 8 ? (x * 3 + al) & 255 : x)))]);
        b = mp3({ id3: id3v2(frames), frames: 20 + k });
        ext = 'mp3';
      } else if (kind === 1) {
        b = flac({ comments: tags, samples: 44100 * (120 + k) });
        ext = 'flac';
      } else if (kind === 2) {
        b = ogg({ comments: tags, granule: 44100 * (100 + k) });
        ext = 'ogg';
      } else {
        b = mp4({ items: { '©nam': title, '©ART': artist, '©alb': album, '©day': tags.DATE }, track: [no, 10], seconds: 90 + k });
        ext = 'm4a';
      }
      const f = join(folder, `${String(no).padStart(2, '0')} ${title}.${ext}`);
      files.push(f);
      writes.push(writeFile(f, b));
    }
    await Promise.all(writes);
  }
  return { files };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() || '\0')) {
  const [dir, n] = process.argv.slice(2);
  const t0 = Date.now();
  await makeLibrary(dir, Number(n) || 1000);
  console.log(`wrote ${Number(n) || 1000} tracks to ${dir} in ${Date.now() - t0} ms`);
}
