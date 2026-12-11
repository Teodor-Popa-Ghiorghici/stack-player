/* The only library-service methods the main process may call (utility.js checks too). */
import { PLAYLIST_METHODS } from './playlists/methods.js';
export const METHODS = [
  'roots', 'addRoot', 'removeRoot', 'scan', 'stopScan', 'watch', 'tracks', 'albums', 'artists',
  'folders', 'track', 'search', 'coverFile', 'rate', 'played', 'stats',
  /* B10 */
  'edit', 'unedit', 'label', 'facets', 'labelsOf', 'info', 'moveFiles',
  /* B16 */
  ...PLAYLIST_METHODS,
];
