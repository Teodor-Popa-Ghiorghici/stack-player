/* Shell area (B01): open-with and second-instance requests, crash-safe session,
   OS media controls, tray and window settings. Mounted from app.js after boot. */
import { registerShellCommands } from './commands.js';
import { keepSession } from './session.js';
import { wireMediaSession } from './media-session.js';
import { mountTitlebar } from './titlebar.js';
import { planOpen } from '../../shared/shell/session.js';
import { commandFor } from '../../shared/shell/media.js';
import { createBus } from '../../contracts/events.js';

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {{tracks: Track[], lyrics: string[], themes: string[], skipped: string[], mode: 'play' | 'enqueue'}} OpenPayload */

/**
 * .lrc and .stacktheme files opened from the OS, for the lyrics (B13) and theme (B18)
 * areas: `shellEvents.on('lyrics', ...)`. Late subscribers read `opened`.
 * @type {import('../../contracts/events.js').Bus<{lyrics: {paths: string[]}, themes: {paths: string[]}}>}
 */
export const shellEvents = createBus();
export const opened = {
  lyrics: /** @type {string[]} */ ([]),
  themes: /** @type {string[]} */ ([]),
};

/** @param {any} ctx */
export async function mountShell(ctx) {
  const { engine, settings, i18n, bridge } = ctx;
  await i18n.load(['shell']);
  let volume = 1;
  /* the legacy engine (B02) exposes its own volume, which the face's VOL knob sets;
     read it so the session saves what the user hears */
  const engineVol = () => {
    const v = typeof engine.params === 'function' ? engine.params()?.vol : undefined;
    return typeof v === 'number' ? v : volume;
  };
  const vol = {
    getVolume: engineVol,
    /** @param {number} v */
    setVolume: (v) => {
      volume = Math.max(0, Math.min(1, v));
      engine.setVolume(volume);
      void session.save();
    },
  };
  registerShellCommands(ctx, vol);
  const session = keepSession(ctx, vol);
  wireMediaSession(ctx);
  if (settings.get('app.frame') === 'frameless') {
    loadCss();
    mountTitlebar(ctx);
  }

  const pushPrefs = () =>
    bridge.shell?.prefs(settings.area('app'), {
      show: i18n.t('shell:tray.show'),
      toggle: i18n.t('shell:cmd.toggle'),
      next: i18n.t('shell:cmd.next'),
      prev: i18n.t('shell:cmd.prev'),
      quit: i18n.t('shell:tray.quit'),
      tip: i18n.t('shell:tray.tip'),
    });
  settings.subscribe('app', (/** @type {string} */ k) => {
    if (k !== 'app.session') pushPrefs();
  });
  i18n.events.on('changed', pushPrefs);
  pushPrefs();

  bridge.shell?.onAction((/** @type {string} */ a) => runAction(ctx, a));
  /* B24: the taskbar thumbnail's play/pause button shows what a press would do */
  engine.events.on('state', (/** @type {any} */ e) => bridge.shell?.playing?.(e.state === 'playing'));

  /** @param {OpenPayload} p */
  const open = async (p) => {
    const plan = planOpen(p.mode, p.tracks.length, engine.queue.list().length);
    if (plan.op === 'set') {
      await engine.queue.set(p.tracks, plan.start);
      if (plan.play) await engine.play();
    } else if (plan.op === 'add') engine.queue.add(p.tracks);
    for (const kind of /** @type {const} */ (['lyrics', 'themes'])) {
      if (!p[kind].length) continue;
      opened[kind].push(...p[kind]);
      shellEvents.emit(kind, { paths: [...p[kind]] });
    }
    bridge.log('info', 'opened', { mode: p.mode, tracks: p.tracks.length, op: plan.op });
  };

  /* a broken saved session must never stop open requests from arriving */
  await session.restore().catch((e) => bridge.log('error', `session restore: ${e}`));
  /* requests are applied in order: launch args first, then any second instance */
  let chain = Promise.resolve();
  const enqueue = (/** @type {OpenPayload} */ p) => {
    chain = chain.then(() => open(p)).catch((e) => bridge.log('error', `open: ${e}`));
  };
  bridge.shell?.onOpen(enqueue);
  for (const p of (await bridge.shell?.listen()) || []) enqueue(p);
  await chain;

  if (bridge.testMode) {
    /** @type {any} */ (globalThis).__stack.shell = () => ({
      queue: engine.queue.list().map((/** @type {Track} */ t) => t.path),
      index: engine.queue.index(),
      state: engine.state(),
      pos: engine.clock(),
      volume: engineVol(),
      opened: structuredClone(opened),
    });
  }
}

/** Tray items and global media keys. @param {any} ctx @param {string} action */
async function runAction(ctx, action) {
  const id = commandFor(action, (x) => ctx.commands.has(x));
  if (id) await ctx.commands.run(id).catch(() => {});
}

function loadCss() {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./shell.css', import.meta.url).href;
  document.head.append(l);
}
