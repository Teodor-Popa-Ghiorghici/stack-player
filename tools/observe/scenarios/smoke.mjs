/* Open, play, pause, seek, next, quit. Transport command ids are candidates because
   B02 (legacy engine) and B09 (real engine) name them; steps for parts that are not
   built yet are skipped, not failed. Pass --library <folder> to open real tracks. */

const PLAY = ['player.play', 'transport.play', 'engine.play', 'player.toggle'];
const PAUSE = ['player.pause', 'transport.pause', 'engine.pause', 'player.toggle'];
const SEEK = ['player.seek', 'transport.seek', 'engine.seek'];
const NEXT = ['player.next', 'transport.next', 'engine.next'];

/** @type {import('../lib/scenario.mjs').Scenario} */
export default {
  name: 'smoke',
  steps: [
    { wait: { path: 'title', not: '' }, label: 'open (window ready)' },
    { screenshot: 'open' },
    { command: PLAY, optional: true },
    { wait: { path: 'engine', equals: 'playing' }, optional: true, timeout: 3000 },
    { screenshot: 'playing' },
    { command: PAUSE, optional: true },
    { wait: { path: 'engine', equals: 'paused' }, optional: true, timeout: 3000 },
    { command: SEEK, args: 30, optional: true },
    { command: NEXT, optional: true },
    { screenshot: 'after-next' },
    { quit: true },
  ],
};
