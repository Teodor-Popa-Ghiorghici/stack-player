/* Commands of the tap-to-sync editor. A tap is stamped at the audio clock when the key went
   down: the handler's delay is taken off, scaled by the playback speed. */
import { createTap } from '../../shared/lyrics-tools/tap.js';
import { lrcFor } from '../../shared/lyrics-tools/targets.js';
import { onDisk } from './api.js';

/** @typedef {import('../../contracts/library.js').Track} Track */

/** Seconds a nudge moves a line (Shift: a finer step). */
const NUDGE = 0.05;
const FINE = 0.01;

/** @param {any} V @returns {(() => void)[]} */
export function registerTapCommands(V) {
  const { S, c } = V;
  const { commands, settings, engine } = c;
  /** @type {(() => void)[]} */
  const offs = [];
  /** @param {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} s */
  const reg = (s) => offs.push(commands.register({ icon: 'lyrics', labelKey: `lyricstools:cmd.${s.id.slice(12)}`, ...s }));
  const on = () => S.view === 'tap' && !!S.tap.model;
  const focusList = () => /** @type {HTMLElement | null} */ (V.frame.box()?.querySelector('.lt-tap-lines'))?.focus();
  const speed = () => {
    const amp = engine.stages?.().find((/** @type {any} */ s) => s.id === 'amp');
    return Number(amp?.params?.speed) || 1;
  };

  reg({
    id: 'lyricstools.tap',
    /** @param {{track?: Track, text?: string}} [a] */
    async run(a) {
      const playing = engine.current();
      const track = a?.track && onDisk(a.track) ? a.track : playing && onDisk(playing) ? playing : null;
      if (a?.track && engine.current()?.id !== a.track.id) await engine.queue.set([a.track], 0);
      /* lyrics the panel already shows as plain text are the natural start */
      let text = typeof a?.text === 'string' ? a.text : '';
      const now = c.lyricsNow?.();
      if (!text && track && now?.track?.id === track.id && now.state === 'unsynced') text = now.doc.lines.map((/** @type {any} */ l) => l.text).join('\n');
      S.tap = { track: track ?? null, text, model: null, sel: -1, preview: false, note: '' };
      V.show('tap');
    },
  });
  reg({ id: 'lyricstools.tap-text', hidden: true, enabled: () => S.view === 'tap', run: (text) => void (S.tap.text = String(text ?? '').slice(0, 200000)) });
  reg({
    id: 'lyricstools.tap-start',
    enabled: () => S.view === 'tap' && !!S.tap.track,
    async run(text) {
      if (typeof text === 'string') S.tap.text = text;
      V.stopPreview();
      S.tap.model = createTap(S.tap.text, { words: !!settings.get('lyricstools.tapWords') });
      S.tap.sel = -1;
      S.tap.note = '';
      V.draw();
      focusList();
      if (engine.current()?.id !== S.tap.track.id) await engine.queue.set([S.tap.track], 0);
      engine.seek(0);
      await engine.play();
      return S.tap.model.lines.length;
    },
  });
  reg({
    id: 'lyricstools.tap-words',
    toggled: () => !!settings.get('lyricstools.tapWords'),
    run(v) {
      const next = typeof v === 'boolean' ? v : !settings.get('lyricstools.tapWords');
      settings.set('lyricstools.tapWords', next);
      S.tap.model?.setWords(next);
      V.draw();
    },
  });
  reg({
    id: 'lyricstools.tap-key',
    hidden: true,
    enabled: on,
    /** @param {{key: string, shift?: boolean, lag?: number}} a */
    run(a) {
      const m = S.tap.model;
      const key = a?.key;
      if (key === ' ' || key === 'Enter') {
        const t = engine.clock() - (Math.min(Number(a.lag) || 0, 500) / 1000) * speed();
        const line = m.at.line;
        if (!m.tap(t)) return null;
        S.tap.sel = line;
        S.parts.lines();
        return t;
      }
      if (key === 'Backspace') {
        m.undo();
        S.tap.sel = Math.max(-1, m.at.line);
      } else if (key === 'ArrowUp' || key === 'ArrowDown') {
        S.tap.sel = Math.max(0, Math.min(m.lines.length - 1, S.tap.sel + (key === 'ArrowUp' ? -1 : 1)));
      } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
        const step = (a.shift ? FINE : NUDGE) * (key === 'ArrowLeft' ? -1 : 1);
        m.nudge(S.tap.sel, step);
        V.preview.kick();
      }
      S.parts.lines();
      return S.tap.sel;
    },
  });
  reg({
    id: 'lyricstools.tap-from',
    hidden: true,
    enabled: on,
    run(i) {
      const m = S.tap.model;
      if (i === null || !Number.isInteger(Number(i))) return null;
      const n = Math.max(0, Math.min(m.lines.length - 1, Number(i)));
      /* back to just before the line before it, so there is time to tap */
      const before = n > 0 ? m.lines[n - 1].t : 0;
      m.from(n);
      S.tap.sel = n;
      engine.seek(Math.max(0, (before ?? 0) - 1));
      S.parts.lines();
      focusList();
      return n;
    },
  });
  reg({
    id: 'lyricstools.tap-preview',
    enabled: on,
    toggled: () => S.tap.preview,
    async run() {
      if (S.tap.preview) return void (V.stopPreview(), V.draw(), focusList());
      S.tap.preview = true;
      V.draw();
      const doc = S.tap.model.toDoc();
      engine.seek(Math.max(0, (doc.lines[0]?.t ?? 0) - 2));
      await engine.play();
      V.preview.start({
        doc: () => S.tap.model?.toDoc() ?? null,
        offset: () => 0,
        length: S.tap.track.duration,
        host: () => V.frame.box()?.querySelector('.lt-tap-pv') ?? null,
      });
      focusList();
    },
  });
  reg({
    id: 'lyricstools.tap-save',
    enabled: () => on() && S.tap.model.tapped() > 0 && !!c.bridge,
    async run() {
      const tr = S.tap.track;
      const doc = S.tap.model.toDoc();
      const where = settings.get('lyricstools.saveTo') === 'store' ? 'store' : 'music';
      const r = await c.bridge.save({ audio: tr.path, where, lrc: lrcFor(doc, tr), artist: tr.artist, title: tr.title });
      S.written.push(r.file);
      S.tap.note = 'lyricstools:tap.saved';
      V.stopPreview();
      V.draw();
      if (commands.has('lyrics.reload')) await commands.run('lyrics.reload').catch(() => {});
      return r.file;
    },
  });
  return offs;
}
