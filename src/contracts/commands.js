/* Commands: every user action is one. B00 core; B11 adds keys, chords and the palette
   on top of this registry without changing it. Areas register in their own commands.js. */
import { createBus } from './events.js';

/**
 * @typedef {object} CommandSpec
 * @property {string} id            dotted, area first: 'player.toggle', 'library.search'
 * @property {string} labelKey      i18n key, e.g. 'player:toggle'
 * @property {string} [icon]        icon id from the theme
 * @property {string[]} [keys]      default key bindings, e.g. ['Space'] (B11 resolves them)
 * @property {(args?: any) => unknown | Promise<unknown>} run
 * @property {() => boolean} [enabled]
 * @property {() => boolean} [toggled]  for on/off commands; undefined means not a toggle
 * @property {() => boolean} [when]     B11: keys run it only while true (its scope, e.g. the face is showing)
 * @property {boolean} [hidden]         B11: needs arguments or serves one widget; not offered in the palette or keys editor
 * @property {string} [scope]          B10: a screen whose `when` excludes the others' ('face', 'library'): the same key in two scopes is no conflict
 */

/**
 * @typedef {object} CommandInfo
 * @property {string} id
 * @property {string} labelKey
 * @property {string} [icon]
 * @property {string[]} keys
 * @property {boolean} enabled
 * @property {boolean | undefined} toggled
 * @property {boolean} [hidden]
 * @property {string} [scope]
 */

/**
 * @typedef {object} Commands
 * @property {(spec: CommandSpec) => () => void} register  returns unregister
 * @property {(id: string, args?: any) => Promise<unknown>} run  rejects on unknown or disabled
 * @property {(id: string) => boolean} has
 * @property {(id: string) => CommandInfo | undefined} get
 * @property {() => CommandInfo[]} list   sorted by id
 * @property {(id: string) => boolean} [active]  B11: registered, enabled and in scope (`when`)
 * @property {import('./events.js').Bus<{ran: {id: string, args: any, ms: number}, changed: {id: string}, failed: {id: string, error: unknown}}>} events
 */

const ID = /^[a-z][a-z0-9]*(\.[a-z0-9-]+)+$/;

/** @returns {Commands} */
export function createCommands() {
  /** @type {Map<string, CommandSpec>} */
  const reg = new Map();
  /** @type {Commands['events']} */
  const events = createBus();
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  /** @param {CommandSpec} s @returns {CommandInfo} */
  const info = (s) => ({
    id: s.id,
    labelKey: s.labelKey,
    icon: s.icon,
    keys: s.keys ? [...s.keys] : [],
    enabled: s.enabled ? !!s.enabled() : true,
    toggled: s.toggled ? !!s.toggled() : undefined,
    ...(s.hidden ? { hidden: true } : {}),
    ...(s.scope ? { scope: s.scope } : {}),
  });

  return {
    events,
    register(spec) {
      if (!ID.test(spec.id)) throw new Error(`bad command id "${spec.id}" (want area.name)`);
      if (!spec.labelKey) throw new Error(`command ${spec.id} needs a labelKey`);
      if (typeof spec.run !== 'function') throw new Error(`command ${spec.id} needs run()`);
      if (reg.has(spec.id)) throw new Error(`command ${spec.id} already registered`);
      reg.set(spec.id, spec);
      events.emit('changed', { id: spec.id });
      return () => {
        if (reg.get(spec.id) === spec) {
          reg.delete(spec.id);
          events.emit('changed', { id: spec.id });
        }
      };
    },
    async run(id, args) {
      const s = reg.get(id);
      if (!s) throw new Error(`unknown command ${id}`);
      if (s.enabled && !s.enabled()) throw new Error(`command ${id} is disabled`);
      const t0 = now();
      try {
        const out = await s.run(args);
        events.emit('ran', { id, args, ms: now() - t0 });
        return out;
      } catch (error) {
        events.emit('failed', { id, error });
        throw error;
      }
    },
    has: (id) => reg.has(id),
    get(id) {
      const s = reg.get(id);
      return s && info(s);
    },
    list: () => [...reg.values()].map(info).sort((a, b) => (a.id < b.id ? -1 : 1)),
    active(id) {
      const s = reg.get(id);
      return !!s && (!s.enabled || !!s.enabled()) && (!s.when || !!s.when());
    },
  };
}
