/* B10: every view of the library screen on the fixture library (400 invented tracks):
   the first-run screen, each sidebar place, an album's page, an artist's, a genre's,
   search results, a picked row with its menu. `npm run observe -- library`. */
import { makeFakeLibraryData } from '../../fixtures/library-fake.mjs';

const PLACES = ['albums', 'artists', 'genres', 'years', 'composers', 'folders', 'tracks', 'favourites', 'recent', 'played', 'queue'];

/** @type {import('../lib/scenario.mjs').Scenario} */
export default {
  name: 'library',
  steps: () => {
    const data = makeFakeLibraryData(400);
    const t = data.tracks[0];
    return [
      { sleep: 400, label: 'settle after ready' },
      { command: 'firstrun.start-empty', optional: true },
      { command: 'legacy.load-fake-library', args: data },
      { command: 'face.show-library' },
      ...PLACES.flatMap((p) => [{ command: 'library.show', args: p }, { sleep: 300 }, { screenshot: `library-${p}` }]),
      { command: 'library.show', args: 'albums' },
      { sleep: 200 },
      { command: 'library.open', args: 0 },
      { sleep: 300 },
      { screenshot: 'library-album-page' },
      { command: 'library.show', args: 'artists' },
      { sleep: 200 },
      { command: 'library.open', args: 0 },
      { sleep: 300 },
      { screenshot: 'library-artist-page' },
      { command: 'library.show', args: `genre:${t.genre}` },
      { sleep: 300 },
      { screenshot: 'library-genre-page' },
      { command: 'library.search', args: t.title.split(' ')[0] },
      { sleep: 300 },
      { screenshot: 'library-search' },
      { command: 'library.show', args: 'tracks' },
      { sleep: 200 },
      { command: 'library.click', args: { i: 2 } },
      { command: 'library.click', args: { i: 6, shift: true } },
      { command: 'library.menu', args: { i: 4, x: 600, y: 260 } },
      { sleep: 200 },
      { screenshot: 'library-picked-menu' },
      { command: 'library.clear-selection' },
      { command: 'library.clear-selection' },
    ];
  },
};
