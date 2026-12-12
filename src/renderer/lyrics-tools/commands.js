/* Commands of the AI workflow and the .lrc import. */
import { songsFor, librarySongs } from './api.js';
import { loadTracks, setBatch, readReply } from './ai.js';
import { matchInto } from './importer.js';
import { lrcFor } from '../../shared/lyrics-tools/targets.js';
import { toPromptSongs, batches } from '../../shared/lyrics-tools/songs.js';

/** @typedef {import('../../contracts/library.js').Track} Track */

/** @param {any} V @returns {(() => void)[]} */
export function registerToolCommands(V) {
  const { S, c } = V;
  const { commands, settings, engine } = c;
  /** @type {(() => void)[]} */
  const offs = [];
  /** @param {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} s */
  const reg = (s) => offs.push(commands.register({ icon: 'lyrics', labelKey: `lyricstools:cmd.${s.id.slice(12)}`, ...s }));
  const showing = (/** @type {string} */ v) => () => S.view === v;
  const mode = () => /** @type {'lyrics' | 'sources'} */ (settings.get('lyricstools.mode') === 'sources' ? 'sources' : 'lyrics');

  /** @param {{tracks?: Track[], all?: boolean}} [a] */
  async function openAi(a) {
    S.ai = { ...S.ai, ...fresh() };
    V.show('ai');
    const tracks = await songsFor(c, a && typeof a === 'object' ? a : {});
    loadTracks(S.ai, tracks, mode());
    c.log('info', 'lyrics tools: ai', { songs: tracks.length, batches: S.ai.batches.length });
    if (S.view === 'ai') V.draw();
    return { songs: tracks.length, batches: S.ai.batches.length };
  }
  const fresh = () => ({ looking: true, tracks: [], batches: [], rows: [], saved: {}, preview: null, note: '', reply: '', parsed: false });

  reg({ id: 'lyricstools.ai', run: (a) => openAi(a) });
  reg({ id: 'lyricstools.ai-missing', run: () => openAi({ all: true }) });
  reg({ id: 'lyricstools.close', hidden: true, enabled: () => !!S.view, run: () => V.close() });
  reg({
    id: 'lyricstools.mode',
    hidden: true,
    run(m) {
      settings.set('lyricstools.mode', m === 'sources' ? 'sources' : 'lyrics');
      const { songs } = toPromptSongs(S.ai.tracks);
      const at = S.ai.batch;
      S.ai.batches = batches(songs, mode());
      setBatch(S.ai, at);
      V.draw();
    },
  });
  reg({ id: 'lyricstools.batch', enabled: () => S.view === 'ai' && S.ai.batches.length > 1, run: (i) => (V.stopPreview(), setBatch(S.ai, Number.isFinite(Number(i)) && i !== undefined ? Number(i) : S.ai.batch + 1), V.draw(), S.ai.batch) });
  reg({
    id: 'lyricstools.copy',
    enabled: showing('ai'),
    async run(a) {
      const text = a && typeof a.text === 'string' ? a.text : S.ai.batches[S.ai.batch]?.prompt;
      if (!text) return false;
      const ok = await (c.bridge ? c.bridge.copy(text).then(() => true, () => false) : Promise.resolve(false));
      if (!a?.text) (S.ai.copied = ok ? 'ok' : 'fail'), V.draw();
      return ok;
    },
  });
  reg({
    id: 'lyricstools.paste',
    enabled: showing('ai'),
    async run() {
      const text = c.bridge ? await c.bridge.paste().catch(() => '') : '';
      readReply(S.ai, text);
      V.draw();
      return S.ai.rows.length;
    },
  });
  reg({ id: 'lyricstools.reply', hidden: true, enabled: showing('ai'), run: (text) => (readReply(S.ai, String(text ?? '')), S.parts.review(), S.ai.rows.length) });
  reg({
    id: 'lyricstools.preview',
    hidden: true,
    enabled: showing('ai'),
    async run(id) {
      V.stopPreview();
      const row = S.ai.rows.find((/** @type {any} */ r) => r.id === id);
      const track = S.ai.byId.get(id);
      if (!row?.doc || !track) return void S.parts.review();
      S.ai.preview = id;
      S.parts.review();
      await engine.queue.set([track], 0);
      await engine.play();
      V.preview.start({ doc: () => row.doc, offset: () => row.offset, length: track.duration, host: () => V.frame.box()?.querySelector('.lt-preview') ?? null });
    },
  });
  reg({
    id: 'lyricstools.offset',
    hidden: true,
    run(a) {
      const row = S.ai.rows.find((/** @type {any} */ r) => r.id === a?.id);
      if (!row) return null;
      row.offset = Math.max(-5, Math.min(5, Math.round(Number(a.s) * 1000) / 1000 || 0));
      V.preview.kick();
      return row.offset;
    },
  });
  reg({
    id: 'lyricstools.pick',
    hidden: true,
    run(a) {
      if (S.view === 'import') {
        const r = S.imp.rows[Number(a?.i)];
        if (r) r.save = !!a.on;
      } else {
        const r = S.ai.rows.find((/** @type {any} */ x) => x.id === a?.id);
        if (r) r.save = !!a.on && r.canSave;
      }
      V.draw();
    },
  });
  reg({ id: 'lyricstools.save-to', hidden: true, run: (w) => (settings.set('lyricstools.saveTo', w === 'store' ? 'store' : 'music'), V.draw()) });

  /** Writes each job, then says what happened and lets the lyrics panel look again. @param {{track: Track, lrc: () => Promise<string>, done: () => void}[]} jobs @param {any} s */
  async function write(jobs, s) {
    if (!c.bridge || !jobs.length) return { saved: 0, failed: jobs.length };
    s.saving = true;
    V.draw();
    let saved = 0, failed = 0, moved = 0;
    const where = settings.get('lyricstools.saveTo') === 'store' ? 'store' : 'music';
    for (const j of jobs) {
      try {
        const r = await c.bridge.save({ audio: j.track.path, where, lrc: await j.lrc(), artist: j.track.artist, title: j.track.title });
        saved++;
        if (r.moved) moved++;
        S.written.push(r.file);
        j.done();
      } catch (e) {
        failed++;
        c.log('warn', `lyrics save: ${/** @type {any} */ (e)?.message || e}`);
      }
    }
    s.saving = false;
    s.note = failed ? 'lyricstools:save.failed' : moved ? 'lyricstools:save.moved' : 'lyricstools:save.done';
    s.noteParams = { count: failed || moved || saved };
    V.draw();
    if (saved && commands.has('lyrics.reload')) await commands.run('lyrics.reload').catch(() => {});
    return { saved, failed, moved };
  }

  reg({
    id: 'lyricstools.save',
    enabled: () => S.view === 'ai' && !S.ai.saving,
    run() {
      const jobs = S.ai.rows
        .filter((/** @type {any} */ r) => r.save && r.canSave && r.doc && !S.ai.saved[r.id] && S.ai.byId.get(r.id))
        .map((/** @type {any} */ r) => {
          const track = /** @type {Track} */ (S.ai.byId.get(r.id));
          return { track, lrc: async () => lrcFor(r.doc, track, r.offset), done: () => (S.ai.saved[r.id] = true) };
        });
      return write(jobs, S.ai);
    },
  });

  /* ---- import ---- */
  /** @param {{folder?: string, files?: string[]}} q */
  async function scan(q) {
    if (!c.bridge) return { files: 0, matched: 0 };
    S.imp = { ...S.imp, phase: 'scanning', rows: [], note: '' };
    if (S.view !== 'import') V.show('import');
    else V.draw();
    const [r, tracks] = await Promise.all([c.bridge.scan(q), librarySongs(c)]);
    const playing = engine.current();
    if (playing?.path && !tracks.some((t) => t.id === playing.id)) tracks.push(playing);
    matchInto(S.imp, r.files, tracks);
    V.draw();
    return { files: S.imp.files, matched: S.imp.rows.length };
  }
  reg({ id: 'lyricstools.import', run: (folder) => (typeof folder === 'string' && folder ? scan({ folder }) : (V.show('import'), null)) });
  reg({
    id: 'lyricstools.import-folder',
    enabled: showing('import'),
    async run(folder) {
      const dir = typeof folder === 'string' && folder ? folder : await c.pickFolder();
      return dir ? scan({ folder: dir }) : null;
    },
  });
  reg({ id: 'lyricstools.import-files', hidden: true, run: (files) => scan({ files: Array.isArray(files) ? files.map(String) : [] }) });
  reg({
    id: 'lyricstools.import-save',
    enabled: () => S.view === 'import' && !S.imp.saving,
    run() {
      const jobs = S.imp.rows
        .filter((/** @type {any} */ r) => r.save && !r.saved)
        .map((/** @type {any} */ r) => ({ track: r.track, lrc: () => /** @type {any} */ (c.bridge).read(r.lrc.path), done: () => (r.saved = true) }));
      return write(jobs, S.imp);
    },
  });
  return offs;
}
