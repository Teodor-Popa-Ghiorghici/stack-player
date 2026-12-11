/* B16: the playlist method names, apart from their code: the main process checks calls
   against them without loading the database modules. */

/** The methods of playlistMethods() (index.js); METHODS in ../methods.js includes them. */
export const PLAYLIST_METHODS = [
  'plList', 'plCreate', 'plRename', 'plMove', 'plPlace', 'plDelete', 'plRestore', 'plAdd', 'plRemoveAt', 'plReorder',
  'plSetItems', 'plItems', 'plTracks', 'plRules', 'plSetRules', 'plReseed', 'plPreview', 'plImport', 'plExport',
  'logPlay', 'logPlayMs', 'history', 'review', 'exportListens', 'setRating', 'resumeGet', 'resumeSet',
];
