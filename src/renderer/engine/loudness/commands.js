/* The loudness commands (B12): modes, the limiter, headroom, clipping prevention, the
   loudness scan and writing tags. Words from locales/<lang>/loudness.json. */
export const MODES = /** @type {const} */ (['off', 'track', 'album', 'auto']);

/**
 * @param {{commands: import('../../../contracts/commands.js').Commands, settings: import('../../../contracts/settings.js').Settings,
 *   i18n: import('../../../contracts/i18n.js').I18n, engine: any, say: (key: string, p?: Record<string, unknown>) => void,
 *   refresh: () => Promise<void>, lib: any}} o
 */
export function registerLoudnessCommands(o) {
  const { settings: s, say } = o;
  const reg = (/** @type {Omit<import('../../../contracts/commands.js').CommandSpec, 'labelKey'>} */ c) =>
    o.commands.register({ labelKey: `loudness:cmd.${c.id.slice('loudness.'.length)}`, ...c });
  /** @param {string} m */
  const setMode = (m) => {
    s.set('loudness.mode', m);
    say('loudness:note.mode', { mode: o.i18n.t(`loudness:mode.${m}`) });
    return m;
  };
  reg({
    id: 'loudness.mode',
    icon: 'loudness',
    /* with a mode, that one; without, the next in the list */
    run: (/** @type {unknown} */ m) => setMode(MODES.includes(/** @type {any} */ (m)) ? String(m) : MODES[(MODES.indexOf(/** @type {any} */ (s.get('loudness.mode'))) + 1) % MODES.length]),
  });
  for (const m of MODES) reg({ id: `loudness.mode-${m}`, run: () => setMode(m) });
  /** @param {string} key @param {string} note */
  const toggle = (key, note) => () => {
    const on = !s.get(key);
    s.set(key, on);
    say(note, { on: on ? 'yes' : 'no' });
    return on;
  };
  reg({ id: 'loudness.limiter', icon: 'limiter', run: toggle('loudness.limiter', 'loudness:note.limiter') });
  reg({ id: 'loudness.headroom', run: toggle('loudness.headroom', 'loudness:note.headroom') });
  reg({ id: 'loudness.prevent-clipping', run: toggle('loudness.preventClipping', 'loudness:note.prevent') });
  reg({
    id: 'loudness.scan',
    enabled: () => !!o.lib,
    async run() {
      const st = await o.lib.call('r128Status');
      say('loudness:note.scan', { done: 0, total: st.pending });
      const r = await o.lib.call('r128Scan');
      await o.refresh();
      say('loudness:note.scanned', { total: r?.done ?? 0 });
      return r;
    },
  });
  reg({ id: 'loudness.stop-scan', enabled: () => !!o.lib, run: () => o.lib.call('r128Stop') });
  /* only on the user's word: the files of the playing track's album (or the given ids) */
  reg({
    id: 'loudness.write-tags',
    enabled: () => !!o.lib && !!o.engine.current(),
    async run(/** @type {unknown} */ ids) {
      const cur = o.engine.current();
      const list = Array.isArray(ids) ? ids.map(String) : o.engine.queue.list().filter((/** @type {any} */ t) => cur && t.album === cur.album).map((/** @type {any} */ t) => String(t.id));
      const r = /** @type {{result: string}[]} */ (await o.lib.call('r128Write', list));
      const written = r.filter((x) => x.result === 'written').length;
      say('loudness:note.written', { written, skipped: r.length - written });
      return r;
    },
  });
}
