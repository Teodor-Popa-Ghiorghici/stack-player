/* Lyrics (B13): the playing track's lyrics in the layout's 'lyrics' panel, with commands
   for everything the panel does. Registered at import, so the layout finds the panel
   before its first render. */
import { registerPanel } from '../layout/panels.js';
import { createLyrics } from './controller.js';
import { createPanel } from './panel.js';
import { createFollow, seekTarget, RESUME_MS } from './model.js';

/**
 * @param {{bridge: import('../bridge.js').Bridge, engine: any, settings: import('../../contracts/settings.js').Settings,
 *   commands: import('../../contracts/commands.js').Commands, i18n: import('../../contracts/i18n.js').I18n, ready: Promise<unknown>}} o
 */
export function mountLyrics(o) {
  const { commands, settings, engine, i18n } = o;
  loadCss();
  const lyrics = createLyrics({ bridge: o.bridge, engine, log: o.bridge.log });
  const ui = { follow: createFollow(), anchor: 0, frames: 0, shown: { index: -2, active: false, gap: false, pos: 0 } };
  /** @type {Set<ReturnType<typeof createPanel>>} */
  const live = new Set();
  const kickAll = () => live.forEach((p) => p.kick());
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let resume;

  void i18n.load(['lyrics']).then(() => live.forEach((p) => p.words()));
  i18n.events.on('changed', () => live.forEach((p) => p.words()));
  lyrics.events.on('changed', (e) => e.why !== 'offset' && (ui.follow.back(), (ui.anchor = 0)));

  registerPanel('lyrics', () => {
    const p = createPanel({ lyrics, engine, settings, commands, t: i18n.t, ui });
    return {
      mount: (host, rect) => (live.add(p), p.mount(host, rect)),
      resize: (rect) => p.resize(rect),
      dispose: () => (live.delete(p), p.dispose()),
    };
  });

  const synced = () => lyrics.get().state === 'synced';
  const shown = () => lyrics.get().state === 'synced' || lyrics.get().state === 'unsynced';
  /** @param {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} s @param {string} [key] */
  const reg = (s, key) => commands.register({ labelKey: `lyrics:cmd.${key || s.id.split('.')[1]}`, icon: 'lyrics', ...s });
  reg({
    id: 'lyrics.show',
    run: () => (document.querySelector('[data-panel="lyrics"]') ? undefined : commands.run('layout.preset', 'lyrics-first')),
  });
  reg({
    id: 'lyrics.seek-line',
    hidden: true,
    enabled: synced,
    run(i) {
      const s = seekTarget(lyrics.get().doc, Number(i), lyrics.get().offset);
      if (s === null) return false;
      ui.follow.back();
      engine.seek(s);
      kickAll();
      return s;
    },
  });
  reg({ id: 'lyrics.back', enabled: shown, run: () => (ui.follow.back(), kickAll()) });
  reg({
    id: 'lyrics.scroll',
    hidden: true,
    enabled: shown,
    run(d) {
      const n = lyrics.get().doc.lines.length;
      ui.follow.scrolled(performance.now());
      ui.anchor = Math.max(0, Math.min(n - 1, ui.anchor + (Number(d) || 0)));
      clearTimeout(resume);
      /* paused there are no frames: one is asked for when following comes back */
      resume = setTimeout(kickAll, RESUME_MS + 20);
      kickAll();
    },
  });
  const nudge = (/** @type {number} */ d) => () => (lyrics.setOffset(lyrics.get().offset + d), kickAll());
  reg({ id: 'lyrics.offset', hidden: true, enabled: synced, run: (s) => (lyrics.setOffset(Number(s) || 0), kickAll(), lyrics.get().offset) });
  reg({ id: 'lyrics.sooner', enabled: synced, run: nudge(0.1) });
  reg({ id: 'lyrics.later', enabled: synced, run: nudge(-0.1) });
  const toggle = (/** @type {string} */ key) => ({
    toggled: () => !!settings.get(key),
    run: () => settings.set(key, !settings.get(key)),
  });
  reg({ id: 'lyrics.translation', ...toggle('lyrics.translation') });
  reg({ id: 'lyrics.estimate', ...toggle('lyrics.estimate') });
  reg({ id: 'lyrics.reload', run: () => lyrics.reload() });

  addEventListener('beforeunload', () => lyrics.flush());

  /* test hook: what the panel drew last frame, the clock it drew it at, and its frame count */
  const hook = () => {
    const c = lyrics.get();
    const p = [...live][0];
    return {
      state: c.idle ? 'idle' : c.state, source: c.source, offset: c.offset, lines: c.doc.lines.length,
      panel: !!p, lit: p ? p.lit() : -1, rendered: p ? p.rendered() : 0, ...ui.shown,
      following: ui.follow.on(performance.now()), frames: ui.frames,
    };
  };
  return { lyrics, hook, ui };
}

function loadCss() {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./lyrics.css', import.meta.url).href;
  document.head.append(l);
}
