/* B21: the O1 tour of Now Playing. `npm run observe -- nowplaying [--size 1920x1080]`: a
   generated song with synced lyrics plays; the Now Playing preset, then Theater with every
   visual, then every disc style (and the theme's own: Turntable Lounge's vinyl, Cassette
   Deck's reels), each shot with its words checked; the mini player opens and closes. */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { musicWav } from '../../../tests/e2e/helpers/music.mjs';
import { STYLES } from '../../../src/shared/visuals/styles.js';
import { DISCS } from '../../../src/shared/nowplaying/disc.js';

const shot = (/** @type {string} */ label) => [{ sleep: 700 }, { screenshot: label }, { evaluate: 'window.__stack.checkWords(0.4)', label: `words: ${label}` }];

/** @type {import('../lib/scenario.mjs').Scenario} */
export default {
  name: 'nowplaying',
  steps: () => {
    const dir = mkdtempSync(join(tmpdir(), 'stack-observe-np-'));
    const song = join(dir, 'Harbour Lights.wav');
    writeFileSync(song, musicWav(90));
    writeFileSync(join(dir, 'Harbour Lights.lrc'), Array.from({ length: 45 }, (_, i) => `[${String(Math.floor(i * 2 / 60)).padStart(2, '0')}:${String((i * 2) % 60).padStart(2, '0')}.00]Lantern line ${i + 1}`).join('\n') + '\n');
    const track = { id: 'np-observe', path: song, title: 'Harbour Lights', artist: 'Cobalt Harbour', album: 'Generated Tones', duration: 90, codec: 'flac', sampleRate: 96000, bitDepth: 24 };
    return [
      { sleep: 300, label: 'settle after ready' },
      { command: 'firstrun.start-empty', optional: true },
      { evaluate: 'window.__stack.layout', label: 'layout mounted' },
      { evaluate: `window.__stack.settings.set('nowplaying.theaterFullscreen', false)`, label: 'theater stays in the window' },
      { evaluate: `window.__stack.engine.queue.set([${JSON.stringify(track)}], 0).then(() => window.__stack.engine.play())`, label: 'play a generated song' },
      { command: 'nowplaying.show' },
      ...shot('panel'),
      { command: 'nowplaying.queue' },
      ...shot('panel-queue'),
      { command: 'nowplaying.queue' },
      { command: 'nowplaying.theater' },
      ...STYLES.flatMap((s) => [{ command: 'visuals.style', args: s }, ...shot(`theater-${s}`)]),
      { command: 'visuals.style', args: 'mirrored' },
      ...DISCS.flatMap((d) => [{ command: 'nowplaying.disc', args: d }, ...shot(`disc-${d}`)]),
      { command: 'nowplaying.disc', args: 'theme' },
      ...['turntable-lounge', 'cassette-deck', 'paper-light'].flatMap((id) => [{ command: 'theme.set', args: id }, ...shot(`theme-${id}`)]),
      { command: 'theme.set', args: 'holytron-rack' },
      { command: 'nowplaying.theater-leave' },
      { command: 'mini.toggle' },
      { sleep: 800 },
      { command: 'mini.toggle' },
      ...shot('after-mini'),
    ];
  },
};
