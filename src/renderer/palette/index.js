/* The command palette (B11): Ctrl+K, type, Enter. Fuzzy over commands, settings and the
   library; with nothing typed, recent picks come first. Choosing runs the item's
   command and remembers it in palette.recent. */
import { rank, pushRecent } from '../../shared/commands/fuzzy.js';
import { createSources } from './sources.js';
import { createPaletteView } from './view.js';

const LIMIT = 50;

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n,
 *   library: () => import('../../contracts/library.js').Library,
 *   keyHint: (id: string) => string}} o
 */
export function mountPalette(o) {
  const { commands, settings } = o;
  const sources = createSources(o);
  const st = {
    q: '',
    sel: 0,
    /** @type {import('./sources.js').Item[]} */
    items: [],
    /** bumps with each query, so a slow library answer for an old one is dropped */
    gen: 0,
    /** @type {Promise<void>} the answer to the query as typed */
    pending: Promise.resolve(),
  };
  const view = createPaletteView({ commands, i18n: o.i18n });
  const recent = () => /** @type {string[]} */ (settings.get('palette.recent'));

  /** @param {import('./sources.js').Item[]} extra */
  function show(extra) {
    const pool = st.q
      ? [...sources.local(), ...extra]
      : [...sources.recentItems(recent()), ...sources.local()];
    /* recent first: with no query, by recency; with one, as a bonus in the ranking */
    const seen = new Set();
    const uniq = pool.filter((i) => !seen.has(i.key) && seen.add(i.key));
    st.items = st.q ? rank(uniq, st.q, { recent: recent(), limit: LIMIT }) : uniq.slice(0, LIMIT);
    st.sel = Math.max(0, Math.min(st.sel, st.items.length - 1));
    view.render(st);
  }

  /** @param {string} q */
  function query(q) {
    st.q = q;
    st.sel = 0;
    const gen = ++st.gen;
    show([]);
    st.pending = sources
      .fromLibrary(q)
      .catch(() => [])
      .then((lib) => {
        if (gen === st.gen && view.isOpen()) show(lib);
      });
    return st.pending;
  }

  commands.register({
    id: 'palette.open',
    labelKey: 'commands:palette.open',
    icon: 'search',
    keys: ['Ctrl+K'],
    run: () => {
      if (view.isOpen()) return view.close();
      view.open();
      return query('');
    },
  });
  commands.register({
    id: 'palette.close',
    labelKey: 'commands:palette.close',
    hidden: true,
    run: () => view.close(),
  });
  /* args: the text typed */
  commands.register({
    id: 'palette.query',
    labelKey: 'commands:palette.query',
    hidden: true,
    run: (q) => query(String(q ?? '')),
  });
  /* args: +1 or -1 */
  commands.register({
    id: 'palette.move',
    labelKey: 'commands:palette.move',
    hidden: true,
    run: (d) => {
      const n = st.items.length;
      if (n) st.sel = (st.sel + (+d || 0) + n) % n;
      view.render(st);
    },
  });
  /* args: a row index, or none for the selected row. Waits for the library's answer to
     the query as typed, so a fast Enter after typing picks what the user was looking for. */
  commands.register({
    id: 'palette.choose',
    labelKey: 'commands:palette.choose',
    hidden: true,
    run: async (i) => {
      if (typeof i !== 'number') await st.pending;
      const it = st.items[typeof i === 'number' ? i : st.sel];
      if (!it) return;
      view.close();
      settings.set('palette.recent', pushRecent(recent(), it.key));
      return commands.run(it.cmd, it.args);
    },
  });
  /* args: 'area.key' of a boolean setting */
  commands.register({
    id: 'palette.toggle-setting',
    labelKey: 'commands:palette.toggle-setting',
    hidden: true,
    run: (key) => settings.set(String(key), !settings.get(String(key))),
  });

  return { view, state: st, query };
}
