/* The main window's side of the mini player (B21): opens and closes the mini window,
   sends it what is playing (title, position, the lit lyric line, the theme's look), and
   runs the few commands it may ask for. The mini window plays nothing itself. */
import { miniState, sizeOf } from '../../shared/nowplaying/index.js';

/* what the mini window may ask the main window to run */
const ALLOWED = new Set(['player.prev', 'player.toggle', 'player.next', 'mini.toggle', 'mini.size-s', 'mini.size-m', 'mini.size-l', 'mini.on-top', 'mini.lyrics', 'mini.main']);
/* the theme's look the mini window wears (CSS custom properties) */
const LOOK = ['--ui-bg', '--ui-fg', '--ui-surface', '--ui-surface-raised', '--ui-border', '--ui-text', '--ui-text-dim', '--ui-text-bright',
  '--ui-accent', '--ui-on-accent', '--font-ui', '--font-overlay', '--size-text', '--size-small', '--size-radius'];

/**
 * @typedef {object} MiniBridge
 * @property {(o: {size: string, onTop: boolean}) => Promise<boolean>} open
 * @property {() => void} close
 * @property {(o: {size: string, onTop: boolean}) => void} set
 * @property {(s: unknown) => void} push
 * @property {(fn: (id: string) => void) => () => void} onCommand
 * @property {(fn: () => void) => () => void} onClosed
 * @property {(fn: () => void) => () => void} onWant
 * @property {() => void} showMain
 */

/**
 * @param {{bridge: any, commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, engine: any, lyrics: () => any, face: () => any, art: ReturnType<typeof import('../nowplaying/art.js').createArt>}} o
 */
export function mountMiniLink(o) {
  const { commands, settings, engine } = o;
  /** @type {MiniBridge | undefined} */
  const b = o.bridge.mini;
  let open = false, pushes = 0, lastLine = '', lastSent = 0;
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let timer;

  function look() {
    const cs = getComputedStyle(document.documentElement);
    /** @type {Record<string, string>} */
    const out = {};
    for (const k of LOOK) { const v = cs.getPropertyValue(k).trim(); if (v) out[k] = v.slice(0, 200); }
    return out;
  }
  function state() {
    const lyr = o.lyrics()?.get?.();
    return miniState({
      track: engine.current(), pos: engine.current() ? engine.clock() : 0, at: Date.now(), playing: engine.state() === 'playing',
      rate: engine.params?.().speed, lyrics: settings.get('nowplaying.miniLyrics') && lyr ? { doc: lyr.doc, offset: lyr.offset } : null,
      lang: o.i18n.lang(), look: look(), art: o.art.url(),
    });
  }
  /* art can be a large data: URL; it goes only when it changes */
  let lastArt = '';
  function push() {
    if (!open || !b) return;
    const s = state();
    if (s.art === lastArt) s.art = '\u0000same';
    else lastArt = s.art;
    lastLine = s.line;
    lastSent = Date.now();
    pushes++;
    b.push(s);
  }
  /* while playing: a lyric line change goes at once (checked 8 times a second), and the
     clock is corrected every 2 s; paused, nothing runs */
  function pace() {
    clearInterval(timer);
    timer = undefined;
    if (!open || engine.state() !== 'playing') return;
    timer = setInterval(() => {
      if (!open) return;
      const lyr = settings.get('nowplaying.miniLyrics') ? o.lyrics()?.get?.() : null;
      const line = lyr ? miniState({ track: engine.current(), pos: engine.clock(), at: 0, playing: true, lyrics: { doc: lyr.doc, offset: lyr.offset }, lang: '' }).line : '';
      if (line !== lastLine || Date.now() - lastSent > 2000) push();
    }, 125);
  }

  /* play/pause goes through the rack's transport when the rack holds the disc (its lamps
     follow), else straight to the engine (a track queued by another area) */
  function route(/** @type {string} */ id) {
    if (id !== 'player.toggle' || o.face()?.S?.list?.length) return id;
    return engine.state() === 'playing' ? 'player.pause' : 'player.play';
  }

  async function show() {
    if (!b) return false;
    open = await b.open({ size: sizeOf(settings.get('nowplaying.miniSize')), onTop: !!settings.get('nowplaying.miniOnTop') });
    lastArt = '';
    push();
    pace();
    return open;
  }
  function hide() {
    if (!b || !open) return;
    open = false;
    pace();
    b.close();
  }
  if (b) {
    b.onClosed(() => { open = false; pace(); });
    b.onWant(() => { lastArt = ''; push(); });
    b.onCommand((id) => { if (ALLOWED.has(id)) void commands.run(route(id)).catch(() => {}); });
    engine.events.on('track', () => (o.art.refresh(), push()));
    engine.events.on('state', () => (push(), pace()));
    engine.events.on('seeked', push);
    o.art.on(() => { lastArt = ''; push(); });
    o.i18n.events.on('changed', push);
    settings.subscribe('theme', () => setTimeout(push, 80));
    settings.subscribe('nowplaying', (k) => {
      if (k === 'nowplaying.miniSize' || k === 'nowplaying.miniOnTop') open && b.set({ size: sizeOf(settings.get('nowplaying.miniSize')), onTop: !!settings.get('nowplaying.miniOnTop') });
      if (k === 'nowplaying.miniLyrics') push();
    });
  }

  const reg = (/** @type {any} */ s) => commands.register({ icon: 'disc', labelKey: `nowplaying:cmd.${s.id.replace('.', '-')}`, ...s });
  reg({ id: 'mini.toggle', keys: ['Ctrl+Shift+M'], enabled: () => !!b, toggled: () => open, run: () => (open ? hide() : show()) });
  for (const s of ['s', 'm', 'l'])
    reg({ id: `mini.size-${s}`, enabled: () => !!b, toggled: () => sizeOf(settings.get('nowplaying.miniSize')) === s, run: async () => { settings.set('nowplaying.miniSize', s); if (!open) await show(); } });
  reg({ id: 'mini.on-top', enabled: () => !!b, toggled: () => !!settings.get('nowplaying.miniOnTop'), run: () => settings.set('nowplaying.miniOnTop', !settings.get('nowplaying.miniOnTop')) });
  reg({ id: 'mini.lyrics', toggled: () => !!settings.get('nowplaying.miniLyrics'), run: () => settings.set('nowplaying.miniLyrics', !settings.get('nowplaying.miniLyrics')) });
  reg({ id: 'mini.main', enabled: () => !!b, run: () => b?.showMain() });

  return { hook: () => ({ open, pushes, line: lastLine }), show, hide };
}
