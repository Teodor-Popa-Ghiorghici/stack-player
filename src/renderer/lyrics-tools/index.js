/* B15: lyrics tools. "Get lyrics with an AI" (prompt, reply, review, save), import of a
   folder of .lrc files, and the tap-to-sync editor, in one modal window. Every control
   runs a `lyricstools.*` command (commands.js, commands_tap.js); views redraw from the
   state here. */
import { createFrame } from './frame.js';
import { createPreview } from './preview.js';
import { emptyAi, drawAi } from './ai.js';
import { emptyImport, drawImport } from './importer.js';
import { emptyTap, drawTap } from './tap.js';
import { registerToolCommands } from './commands.js';
import { registerTapCommands } from './commands_tap.js';
import { MENU_EXTRA } from '../library/places.js';
import { shellEvents, opened } from '../shell/index.js';

/** @typedef {import('./api.js').ToolsCtx} ToolsCtx */

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, engine: any, bridge: import('../bridge.js').Bridge,
 *   library: () => import('../../contracts/library.js').Library, ui: () => any, lyricsNow?: () => any}} o
 */
export function mountLyricsTools(o) {
  loadCss();
  void o.i18n.load(['lyricstools']);
  /** @type {ToolsCtx} */
  const c = {
    commands: o.commands, settings: o.settings, t: o.i18n.t, engine: o.engine,
    bridge: /** @type {any} */ (o.bridge).lyricstools, log: o.bridge.log, library: o.library, ui: o.ui,
    lyricsNow: o.lyricsNow,
    pickFolder: async () => (o.bridge.dialog ? o.bridge.dialog.folder() : null),
  };
  const frame = createFrame({ commands: o.commands, t: o.i18n.t });
  const preview = createPreview({ engine: o.engine });
  const S = {
    /** @type {'' | 'ai' | 'import' | 'tap'} */
    view: '',
    ai: emptyAi(),
    imp: emptyImport(),
    tap: emptyTap(),
    /** @type {{review: () => void, lines: () => void}} */
    parts: { review() {}, lines() {} },
    /** files written this session, newest last (test hook, logs) */
    written: /** @type {string[]} */ ([]),
  };
  const V = {
    S,
    c,
    frame,
    preview,
    /** Draw the open view again from its state. */
    draw() {
      if (!S.view) return;
      const title = { ai: 'lyricstools:ai.title', import: 'lyricstools:import.title', tap: 'lyricstools:tap.title' }[S.view];
      const keep = frame.box()?.querySelector('.lt-body')?.scrollTop ?? 0;
      const body = frame.open(S.view, title);
      if (S.view === 'ai') S.parts = { ...S.parts, ...drawAi({ c, s: S.ai, body }) };
      else if (S.view === 'import') drawImport({ c, s: S.imp, body });
      else S.parts = { ...S.parts, ...drawTap({ c, s: S.tap, body }) };
      body.scrollTop = keep;
    },
    /** @param {'ai' | 'import' | 'tap'} v */
    show(v) {
      V.stopPreview();
      S.view = v;
      V.draw();
    },
    close() {
      V.stopPreview();
      S.view = '';
      frame.close();
    },
    stopPreview() {
      if (!preview.on()) return;
      preview.stop();
      S.ai.preview = null;
      S.tap.preview = false;
      if (o.engine.state() === 'playing') o.engine.pause();
    },
  };
  o.engine.events.on('state', () => preview.kick());
  i18n_relabel(o.i18n, V);

  const offs = [...registerToolCommands(V), ...registerTapCommands(V)];
  /* right-click over library rows: get lyrics for the picked songs */
  const menu = () => [/** @type {'-'} */ ('-'), { label: o.i18n.t('lyricstools:cmd.ai'), id: 'lyricstools.ai' }];
  MENU_EXTRA.push(menu);
  offs.push(() => MENU_EXTRA.splice(MENU_EXTRA.indexOf(menu), 1));
  /* .lrc files opened from the OS (B01 hands them over): match them like an imported folder */
  const fromOs = (/** @type {string[]} */ paths) => void o.commands.run('lyricstools.import-files', paths).catch((e) => c.log('warn', `lyrics import: ${e?.message || e}`));
  shellEvents.on('lyrics', (e) => fromOs(e.paths));
  if (opened.lyrics.length) fromOs([...opened.lyrics]);

  /* test hook: what the open view shows */
  const hook = () => ({
    view: S.view,
    rows: S.ai.rows.map((r) => ({ id: r.id, category: r.category, save: r.save, problems: r.problems.map((p) => p.key), saved: !!S.ai.saved[r.id] })),
    batches: S.ai.batches.length,
    songs: S.ai.tracks.length,
    imports: S.imp.rows.map((r) => ({ track: r.track.id, file: r.lrc.path, by: r.by, saved: !!r.saved })),
    tap: S.tap.model ? S.tap.model.lines.map((l) => l.t) : null,
    tapAt: S.tap.model ? { ...S.tap.model.at } : null,
    written: [...S.written],
    preview: preview.lit(),
  });
  return { V, hook, dispose: () => offs.forEach((f) => f()) };
}

/** Words follow a change of language: the open view is drawn again. @param {import('../../contracts/i18n.js').I18n} i18n @param {{draw: () => void}} V */
function i18n_relabel(i18n, V) {
  i18n.events.on('changed', () => V.draw());
}

function loadCss() {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./lyricstools.css', import.meta.url).href;
  document.head.append(l);
}
