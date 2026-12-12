/* One line per area. Add yours at the end; never reorder. */
import app from './app.js';
import face from './face.js';
import keys from './keys.js';
import palette from './palette.js';
import library from './library.js';
import engine from './engine.js';
import labels from './labels.js';
import theme from './theme.js';
import playlists from './playlists.js';
import a11y from './a11y.js';
import loudness from './loudness.js';
import lyrics from './lyrics.js';
import nowplaying from './nowplaying.js';
import eq from './eq.js';
import lyricstools from './lyricstools.js';
import playback from './playback.js';
import output from './output.js';

/** @type {import('../migrate.js').AreaSchema[]} */
export const SCHEMAS = [app, face, keys, palette, library, engine, labels, theme, playlists, a11y, loudness, lyrics, nowplaying, eq, lyricstools, playback, output];
import looks from './looks.js';

/** @type {import('../migrate.js').AreaSchema[]} */
export const SCHEMAS = [app, face, keys, palette, library, engine, labels, theme, playlists, a11y, loudness, lyrics, nowplaying, eq, lyricstools, looks];
