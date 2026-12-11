/* Writes a generated library of tiny tagged files (testkit builders, no real music) for
   tests, the e2e speed checks and manual runs: `node src/main/library/testlib.js <dir> <n>`. */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { mp3, flac, id3v2, txt, apic } from '../../shared/tags/testkit.js';
import { ogg, mp4 } from '../../shared/tags/testkit-more.js';

const WORDS = ['Night', 'Café', 'Río', 'Blue', 'Straße', '夜明け', 'サクラ', '사랑', 'Ölmez', 'Echo', 'Glass', 'Żółw', 'Mirror', 'Señal', 'Drift'];
/** A real 8x8 one-colour PNG, so thumbnails can be made from it. @param {number} seed */
function png(seed) {
  const chunk = (/** @type {string} */ type, /** @type {Buffer} */ data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.from([0, 0, 0, 8, 0, 0, 0, 8, 8, 2, 0, 0, 0]);
  const row = [0, ...Array(8).fill([seed & 255, (seed * 7) & 255, (seed * 13) & 255]).flat()];
  const raw = Buffer.from(Array(8).fill(row).flat());
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new Uint8Array(Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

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
    if (al % 3 === 0) await writeFile(join(folder, 'cover.png'), png(al));
    const writes = [];
    for (let k = 0; k < Math.min(10, n - i); k++) {
      const no = k + 1;
      const title = `${word(i + k)} ${word(i * 3 + k)} ${i + k}`;
      const kind = (i + k) % 4;
      const tags = { TITLE: title, ARTIST: artist, ALBUM: album, TRACKNUMBER: `${no}/10`, DATE: String(1970 + (al % 50)), GENRE: word(al) };
      let b, ext;
      if (kind === 0) {
        const frames = /** @type {Array<[string, Uint8Array]>} */ ([['TIT2', txt(title)], ['TPE1', txt(artist)], ['TALB', txt(album)], ['TRCK', txt(`${no}/10`)], ['TDRC', txt(tags.DATE)]]);
        if (al % 3 === 1) frames.push(['APIC', apic('image/png', png(al * 31 + 1))]);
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
