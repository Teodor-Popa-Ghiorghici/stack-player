/* The EQ commands (B17). Every change goes through settings (eq.*), so the editor, the
   palette, keys and buttons all do the same thing. Words from locales/<lang>/eq.json. */
import { cleanBand, cleanProfile, importEqApo, exportEqApo, MAX_BANDS, INVERTS } from './model.js';
import { albumKey, genreKey, newId, dropProfile } from './pick.js';

/**
 * @param {{commands: import('../../../contracts/commands.js').Commands, settings: import('../../../contracts/settings.js').Settings,
 *   eq: import('./index.js').Eq, say: (key: string, p?: Record<string, unknown>) => void,
 *   setKnobs: (gains: number[]) => void, openEditor: (what?: string) => void, t: (k: string) => string}} o
 */
export function registerEqCommands(o) {
  const { settings: s, eq, say } = o;
  const reg = (/** @type {Omit<import('../../../contracts/commands.js').CommandSpec, 'labelKey'>} */ c) =>
    o.commands.register({ labelKey: `eq:cmd.${c.id.slice('eq.'.length)}`, icon: 'eq', ...c });
  const nameOf = (/** @type {string} */ id) => (id ? profiles()[id]?.name || id : o.t('eq:profile.flat'));
  const profiles = () => /** @type {Record<string, any>} */ ({ ...s.get('eq.profiles') });
  /**
   * Plays `id` now: it takes the place of whatever chose the playing one (the album's,
   * the genre's or the device's pin, or the default), so a pick is heard at once.
   * @param {string} id
   */
  function choose(id) {
    const a = eq.active();
    if (a.why === 'default') return s.set('eq.profile', id);
    const map = a.why === 'device' ? 'devices' : a.why === 'album' ? 'albums' : 'genres';
    const key = a.why === 'device' ? eq.device() : a.why === 'album' ? albumKey(eq.track()) : genreKey(eq.track());
    s.set(`eq.${map}`, { ...s.get(`eq.${map}`), [key]: id });
  }
  /** The profile being edited: the one that plays now, made (as "Custom") when it is flat. */
  function editable() {
    const a = eq.active();
    if (a.id && a.profile) return { id: a.id, p: a.profile };
    const all = profiles();
    const id = newId('custom', all);
    const p = cleanProfile({ name: '', bands: [], preamp: 0, auto: true });
    s.set('eq.profiles', { ...all, [id]: p });
    choose(id);
    return { id, p };
  }
  /** @param {string} id @param {import('./model.js').Profile} p */
  const save = (id, p) => s.set('eq.profiles', { ...profiles(), [id]: cleanProfile(p) });
  /** @param {string} key */
  const toggle = (key, /** @type {string} */ note) => () => {
    const on = !s.get(key);
    s.set(key, on);
    say(note, { on: on ? 'yes' : 'no' });
    return on;
  };

  reg({ id: 'eq.editor', keys: ['Ctrl+Shift+E'], run: (what) => o.openEditor(typeof what === 'string' ? what : undefined) });
  reg({ id: 'eq.toggle', toggled: () => !!s.get('eq.on'), run: toggle('eq.on', 'eq:note.on') });
  reg({
    id: 'eq.compare',
    toggled: () => eq.comparing(),
    run: () => {
      eq.setCompare(!eq.comparing());
      say(eq.comparing() ? 'eq:note.compareB' : 'eq:note.compareA');
      return eq.comparing();
    },
  });
  reg({ id: 'eq.level-match', toggled: () => !!s.get('eq.levelMatch'), run: toggle('eq.levelMatch', 'eq:note.levelMatch') });
  reg({
    id: 'eq.crossfeed',
    run: (n) => {
      const v = n == null ? ((Number(s.get('eq.crossfeed')) || 0) + 1) % 4 : Math.max(0, Math.min(3, Math.round(Number(n)) || 0));
      s.set('eq.crossfeed', v);
      say('eq:note.crossfeed', { level: v });
      return v;
    },
  });
  reg({ id: 'eq.swap', toggled: () => !!s.get('eq.swap'), run: toggle('eq.swap', 'eq:note.swap') });
  reg({
    id: 'eq.invert',
    run: (w) => {
      const cur = /** @type {any} */ (s.get('eq.invert'));
      const v = INVERTS.includes(/** @type {any} */ (w)) ? String(w) : INVERTS[(INVERTS.indexOf(cur) + 1) % INVERTS.length];
      s.set('eq.invert', v);
      say('eq:note.invert', { which: v });
      return v;
    },
  });

  /* profiles */
  reg({
    id: 'eq.profile',
    /* with an id, that one ('' flat); without, the next one in the list */
    run: (id) => {
      const ids = ['', ...Object.keys(profiles())];
      const v = typeof id === 'string' && ids.includes(id) ? id : ids[(ids.indexOf(eq.active().id) + 1) % ids.length];
      choose(v);
      say('eq:note.profile', { name: nameOf(v) });
      return v;
    },
  });
  reg({
    id: 'eq.import',
    /* args: {text, name} (paste or a dropped file's text); without, the editor's import box */
    run: (a) => {
      const arg = /** @type {any} */ (a);
      if (!arg || typeof arg.text !== 'string') return o.openEditor('import');
      const r = importEqApo(arg.text, String(arg.name || '').replace(/\.txt$/i, '').replace(/\s*ParametricEQ$/i, '').trim());
      if (!r.profile.bands.length) {
        say('eq:note.importNone');
        return { id: null, warnings: r.warnings };
      }
      const all = profiles();
      const id = newId(r.profile.name || 'autoeq', all);
      s.set('eq.profiles', { ...all, [id]: r.profile });
      choose(id);
      s.set('eq.on', true);
      say('eq:note.imported', { name: r.profile.name || id, bands: r.profile.bands.length, dropped: r.dropped });
      return { id, warnings: r.warnings, dropped: r.dropped };
    },
  });
  reg({
    id: 'eq.export',
    enabled: () => !!eq.active().profile,
    run: async () => {
      const a = eq.active();
      if (!a.profile) return null;
      const text = exportEqApo(a.profile);
      await navigator.clipboard?.writeText(text).catch(() => {});
      say('eq:note.exported');
      return text;
    },
  });
  reg({ id: 'eq.rename', hidden: true, run: (a) => { const { id, name } = /** @type {any} */ (a) || {}; const p = profiles()[id]; if (p) save(id, { ...p, name: String(name || '') }); } }); // prettier-ignore
  reg({
    id: 'eq.delete',
    enabled: () => !!eq.active().profile,
    run: (id) => {
      const which = typeof id === 'string' ? id : eq.active().id;
      if (!which) return;
      const c = dropProfile({ profile: String(s.get('eq.profile')), profiles: profiles(), devices: s.get('eq.devices'), albums: s.get('eq.albums'), genres: s.get('eq.genres') }, which);
      for (const k of /** @type {const} */ (['profiles', 'profile', 'devices', 'albums', 'genres'])) s.set(`eq.${k}`, c[k]);
    },
  });

  /* where a profile plays: the playing one is pinned to the device, the album or the genre */
  /** @param {'devices' | 'albums' | 'genres'} map @param {string} key @param {string} note */
  const pin = (map, key, note) => {
    const id = eq.active().id;
    s.set(`eq.${map}`, { ...s.get(`eq.${map}`), [key]: id });
    say(note, { name: nameOf(id) });
  };
  /** @param {'albums' | 'genres'} map @param {string} key */
  const unpin = (map, key) => {
    const m = { ...s.get(`eq.${map}`) };
    delete m[key];
    s.set(`eq.${map}`, m);
  };
  reg({ id: 'eq.for-device', run: () => pin('devices', eq.device(), 'eq:note.forDevice') });
  reg({ id: 'eq.for-album', enabled: () => !!albumKey(eq.track()), run: () => pin('albums', albumKey(eq.track()), 'eq:note.forAlbum') });
  reg({ id: 'eq.for-genre', enabled: () => !!genreKey(eq.track()), run: () => pin('genres', genreKey(eq.track()), 'eq:note.forGenre') });
  reg({ id: 'eq.clear-album', enabled: () => albumKey(eq.track()) in s.get('eq.albums'), run: () => unpin('albums', albumKey(eq.track())) });
  reg({ id: 'eq.clear-genre', enabled: () => genreKey(eq.track()) in s.get('eq.genres'), run: () => unpin('genres', genreKey(eq.track())) });

  /* bands (the editor's handles and fields; scripts) */
  reg({
    id: 'eq.band-add',
    hidden: true,
    run: (b) => {
      const { id, p } = editable();
      if (p.bands.length >= MAX_BANDS) return say('eq:note.full', { max: MAX_BANDS });
      save(id, { ...p, bands: [...p.bands, cleanBand(b || {})] });
      return p.bands.length;
    },
  });
  reg({
    id: 'eq.band-set',
    hidden: true,
    run: (a) => {
      const { i, patch } = /** @type {any} */ (a) || {};
      const { id, p } = editable();
      if (!p.bands[i]) return;
      save(id, { ...p, bands: p.bands.map((b, k) => (k === i ? cleanBand({ ...b, ...patch }) : b)) });
    },
  });
  reg({ id: 'eq.band-remove', hidden: true, run: (i) => { const { id, p } = editable(); save(id, { ...p, bands: p.bands.filter((_, k) => k !== Number(i)) }); } }); // prettier-ignore
  reg({ id: 'eq.preamp', hidden: true, run: (db) => { const { id, p } = editable(); save(id, { ...p, preamp: Number(db) || 0 }); } }); // prettier-ignore
  reg({ id: 'eq.auto-preamp', toggled: () => eq.active().profile?.auto !== false, run: () => { const { id, p } = editable(); save(id, { ...p, auto: !p.auto }); } }); // prettier-ignore
  /* the graphic view: a knob set from the editor moves the face's knob */
  reg({
    id: 'eq.knob',
    hidden: true,
    run: (a) => {
      const { i, gain } = /** @type {any} */ (a) || {};
      const g = eq.knobs();
      if (!(i in g)) return;
      g[i] = Math.max(-12, Math.min(12, Math.round((Number(gain) || 0) * 2) / 2));
      o.setKnobs(g);
    },
  });
}
