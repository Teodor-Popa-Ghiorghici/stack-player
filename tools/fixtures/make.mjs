#!/usr/bin/env node
/* `npm run fixtures`: writes generated fixtures into fixtures/ (gitignored).
   Later prompts add their generators here (B04: tones, sweeps, tagged files). */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFakeLibraryData } from './library-fake.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');
mkdirSync(OUT, { recursive: true });
const lib = makeFakeLibraryData(Number(process.env.STACK_FAKE_TRACKS) || 600);
writeFileSync(join(OUT, 'library-fake.json'), JSON.stringify(lib));
console.log(`fixtures/library-fake.json: ${lib.tracks.length} tracks`);
