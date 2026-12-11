/* What the palette can find: commands, settings that can be switched, and the library's
   albums, artists and tracks (through the library contract). Each item says which command
   choosing it runs, so the palette itself never acts. */
import { SCHEMAS } from '../../shared/settings/schema/index.js';

/**
 * @typedef {object} Item
 * @property {string} key    stable across sessions: 'cmd:player.next', 'album:<id>' ...
 * @property {string} kind   'command' | 'setting' | 'album' | 'artist' | 'track'
 * @property {string} text   what is searched and shown
 * @property {string} [hint] keys, or a setting's state
 * @property {string} cmd    the command choosing it runs
 * @property {unknown} [args]
 * @property {number} [boost]  ranks a kind above another on a tie (albums over their tracks)
 */

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n,
 *   library: () => import('../../contracts/library.js').Library,
 *   keyHint: (id: string) => string}} o
 */
export function createSources(o) {
  const { commands, settings, i18n } = o;
  const { t } = i18n;
  /** library items seen this session, so recent ones can be shown again with no query */
  /** @type {Map<string, Item>} */
  const seen = new Map();

  /** @returns {Item[]} */
  function local() {
    /** @type {Item[]} */
    const out = [];
    for (const c of commands.list()) {
      if (c.hidden || !c.enabled) continue;
      const state =
        c.toggled === undefined
          ? ''
          : t(c.toggled ? 'commands:palette.on' : 'commands:palette.off');
      out.push({
        key: `cmd:${c.id}`,
        kind: 'command',
        boost: 4,
        text: t(c.labelKey),
        hint: [o.keyHint(c.id), state].filter(Boolean).join('  '),
        cmd: c.id,
      });
    }
    /* a setting is offered once it has a label: booleans switch in place */
    for (const s of SCHEMAS)
      for (const [k, def] of Object.entries(s.defaults)) {
        const lk = `commands:setting.${s.area}.${k}`;
        if (typeof def !== 'boolean' || !i18n.has(lk)) continue;
        const key = `${s.area}.${k}`;
        out.push({
          key: `set:${key}`,
          kind: 'setting',
          text: t(lk),
          hint: t(settings.get(key) ? 'commands:palette.on' : 'commands:palette.off'),
          cmd: 'palette.toggle-setting',
          args: key,
        });
      }
    return out;
  }

  /** @param {string} text @returns {Promise<Item[]>} */
  async function fromLibrary(text) {
    if (text.trim().length < 2) return [];
    const r = await o.library().search(text, 20);
    /** @type {Item[]} */
    const out = [
      ...r.albums.map((a) => ({
        key: `album:${a.id}`,
        kind: 'album',
        boost: 8,
        text: `${a.title} · ${a.artist}`,
        cmd: 'player.play-album',
        args: a.id,
      })),
      ...r.artists.map((a) => ({
        key: `artist:${a.id}`,
        kind: 'artist',
        boost: 8,
        text: a.name,
        cmd: 'player.play-artist',
        args: a.id,
      })),
      ...r.tracks.map((x) => ({
        key: `track:${x.id}`,
        kind: 'track',
        text: `${x.title} · ${x.artist} · ${x.album}`,
        cmd: 'player.play-track',
        args: x.id,
      })),
    ];
    for (const it of out) seen.set(it.key, it);
    return out;
  }

  /** Recent keys still known, as items (library ones only once seen this session). @param {string[]} keys */
  function recentItems(keys) {
    const byKey = new Map(local().map((i) => [i.key, i]));
    return /** @type {Item[]} */ (keys.map((k) => byKey.get(k) || seen.get(k)).filter(Boolean));
  }

  return { local, fromLibrary, recentItems };
}
