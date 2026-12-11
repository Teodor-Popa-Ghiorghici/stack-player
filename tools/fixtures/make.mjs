#!/usr/bin/env node
/* `npm run fixtures [-- --tracks 20000] [-- --only gapless,tags] [-- --force]`
   Writes generated fixtures into fixtures/ (gitignored). Deterministic; each set is
   skipped when its stamp (hash of the generator sources, ffmpeg version and options)
   is unchanged, so CI and repeat runs only rebuild what changed. */
import { mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { makeFakeLibraryData } from './library-fake.mjs';
import { ffmpegVersion } from './lib/ffmpeg.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const OUT = join(ROOT, 'fixtures');
const SETS = ['gapless', 'loudness', 'sweeps', 'edges', 'tags', 'library'];

const { values } = parseArgs({
  options: { tracks: { type: 'string' }, only: { type: 'string' }, force: { type: 'boolean' } },
});
const tracks = Number(values.tracks) || 200;
const only = values.only ? values.only.split(',') : SETS;

mkdirSync(OUT, { recursive: true });
const lib = makeFakeLibraryData(Number(process.env.STACK_FAKE_TRACKS) || 600);
writeFileSync(join(OUT, 'library-fake.json'), JSON.stringify(lib));
console.log(`fixtures/library-fake.json: ${lib.tracks.length} tracks`);

const ffmpeg = ffmpegVersion();
if (!ffmpeg) {
  console.error('fixtures: ffmpeg not found (install it, or set STACK_FFMPEG); audio sets skipped');
  process.exit(1);
}

/** Every generator source plus the listen lib and app DSP files they import. */
function sourceHash() {
  const h = createHash('sha256');
  const walk = (/** @type {string} */ d) => {
    for (const f of readdirSync(d).sort()) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.m?js$/.test(f) && !/\.test\.m?js$/.test(f)) h.update(relative(ROOT, p)).update(readFileSync(p));
    }
  };
  walk(HERE);
  walk(join(ROOT, 'tools', 'listen', 'lib'));
  walk(join(ROOT, 'src', 'shared', 'dsp'));
  return h.digest('hex');
}

const base = sourceHash();
const t0 = performance.now();
/** @type {Record<string, unknown>} */
const index = existsSync(join(OUT, 'manifest.json')) ? JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8')) : {};
for (const name of only) {
  if (!SETS.includes(name)) throw new Error(`unknown set ${name} (sets: ${SETS.join(', ')})`);
  const opts = name === 'library' ? { tracks } : {};
  const stamp = createHash('sha256').update(base).update(ffmpeg).update(JSON.stringify(opts)).digest('hex').slice(0, 16);
  const dir = join(OUT, name);
  const stampFile = join(dir, '.stamp');
  if (!values.force && existsSync(stampFile) && readFileSync(stampFile, 'utf8') === stamp) {
    console.log(`fixtures/${name}: up to date (${stamp})`);
    continue;
  }
  const t = performance.now();
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const { build } = await import(`./sets/${name}.mjs`);
  const manifest = await build(dir, opts);
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1));
  writeFileSync(stampFile, stamp);
  index[name] = { stamp, manifest: `${name}/manifest.json` };
  console.log(`fixtures/${name}: built in ${((performance.now() - t) / 1000).toFixed(1)} s`);
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ ffmpeg, ...index }, null, 1));
console.log(`fixtures: done in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
