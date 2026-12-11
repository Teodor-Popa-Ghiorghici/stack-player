/* App and shell settings (B00 + B01). `session` is written by the shell every 2 s while
   something changes, so a crash or forced kill loses at most 2 s of state. */

/** @typedef {import('../../../contracts/library.js').Track} Track */
/** @typedef {{queue: Track[], index: number, position: number, volume: number, view: string}} Session */

/** @type {Session} */
export const EMPTY_SESSION = { queue: [], index: -1, position: 0, volume: 1, view: '' };

/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'app',
  version: 2,
  defaults: {
    lang: 'en',
    /* 'native' | 'frameless'; read by the main process at window creation */
    frame: 'native',
    /* closing the window hides it to the tray instead of quitting */
    closeToTray: false,
    /* 'os': keys arrive through the OS media session (MPRIS, Windows media overlay);
       'global': the app grabs the media keys itself; 'off' */
    mediaKeys: 'os',
    /* a file opened while the app runs: 'enqueue' | 'play' (--play / --enqueue override) */
    openWhileRunning: 'enqueue',
    restoreSession: true,
    session: EMPTY_SESSION,
  },
  migrations: {
    /* v2 only adds keys; defaults fill them */
    2: (old) => old,
  },
};

/** The enum-like string settings and their allowed values (checked where they are read). */
export const APP_CHOICES = {
  frame: ['native', 'frameless'],
  mediaKeys: ['os', 'global', 'off'],
  openWhileRunning: ['enqueue', 'play'],
};
