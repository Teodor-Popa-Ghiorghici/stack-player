/* Settings. FINAL (B00). Keys are 'area.key'. Each area declares defaults and
   migrations in src/shared/settings/schema/<area>.js. Storage is a backend (IPC to
   <userData>/settings.json in the app, memory in tests); saves are coalesced. */
import { migrateArea } from '../shared/settings/migrate.js';

/** @typedef {import('../shared/settings/migrate.js').AreaSchema} AreaSchema */
/** @typedef {{load: () => Promise<Record<string, unknown>>, save: (all: Record<string, unknown>) => Promise<void>}} SettingsBackend */

/**
 * @typedef {object} Settings
 * @property {() => Promise<void>} ready     load + migrate; call once before get
 * @property {(key: string) => any} get
 * @property {(key: string, value: unknown) => void} set   throws on unknown key or wrong type
 * @property {(key: string) => void} reset  'area.key' or 'area'
 * @property {(prefix: string, fn: (key: string, value: unknown) => void) => () => void} subscribe  prefix 'area' or 'area.key'
 * @property {() => Promise<void>} flush     write pending changes now
 * @property {(area: string) => Record<string, unknown>} area  a copy of one area's values
 */

/**
 * @param {{schemas: AreaSchema[], backend: SettingsBackend, delayMs?: number}} opts
 * @returns {Settings}
 */
export function createSettings({ schemas, backend, delayMs = 250 }) {
  /** @type {Map<string, AreaSchema>} */
  const byArea = new Map(schemas.map((s) => [s.area, s]));
  /** @type {Record<string, Record<string, unknown>>} */
  let data = {};
  /** @type {Record<string, unknown>} */
  let raw = {};
  /** @type {Set<{prefix: string, fn: (k: string, v: unknown) => void}>} */
  const subs = new Set();
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  let loaded = false;

  /** @param {string} key */
  function split(key) {
    const i = key.indexOf('.');
    const area = i < 0 ? key : key.slice(0, i);
    const name = i < 0 ? '' : key.slice(i + 1);
    const schema = byArea.get(area);
    if (!schema) throw new Error(`unknown settings area "${area}"`);
    if (name && !(name in schema.defaults)) throw new Error(`unknown setting "${key}"`);
    return { area, name, schema };
  }

  /** @param {string} key @param {unknown} value */
  function notify(key, value) {
    for (const s of [...subs])
      if (key === s.prefix || key.startsWith(s.prefix + '.')) s.fn(key, value);
  }

  function serialise() {
    /* areas not declared in this build are passed through untouched */
    /** @type {Record<string, unknown>} */
    const all = { ...raw };
    for (const [area, vals] of Object.entries(data))
      all[area] = { _v: byArea.get(area)?.version, ...vals };
    return all;
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void api.flush(), delayMs);
  }

  /** @type {Settings} */
  const api = {
    async ready() {
      raw = (await backend.load()) || {};
      let migrated = false;
      for (const s of schemas) {
        const r = migrateArea(s, raw[s.area]);
        data[s.area] = r.values;
        migrated ||= r.migrated && raw[s.area] !== undefined;
      }
      loaded = true;
      if (migrated) await api.flush();
    },
    get(key) {
      if (!loaded) throw new Error('settings.get before ready()');
      const { area, name } = split(key);
      const v = name ? data[area][name] : data[area];
      return Array.isArray(v) ? [...v] : v && typeof v === 'object' ? structuredClone(v) : v;
    },
    set(key, value) {
      const { area, name, schema } = split(key);
      if (!name) throw new Error('set needs area.key');
      const def = schema.defaults[name];
      const ok = Array.isArray(def)
        ? Array.isArray(value)
        : def === null || typeof value === typeof def;
      if (!ok)
        throw new Error(`setting ${key} expects ${Array.isArray(def) ? 'array' : typeof def}`);
      if (Object.is(data[area][name], value)) return;
      data[area][name] = value;
      notify(key, value);
      schedule();
    },
    reset(key) {
      const { area, name, schema } = split(key);
      for (const k of name ? [name] : Object.keys(schema.defaults)) {
        data[area][k] = structuredClone(schema.defaults[k]);
        notify(`${area}.${k}`, data[area][k]);
      }
      schedule();
    },
    subscribe(prefix, fn) {
      const s = { prefix, fn };
      subs.add(s);
      return () => subs.delete(s);
    },
    async flush() {
      if (timer) clearTimeout(timer);
      timer = null;
      await backend.save(serialise());
    },
    area: (a) => structuredClone(data[split(a).area]),
  };
  return api;
}

/** In-memory backend for tests and for running without Electron. @returns {SettingsBackend & {stored: Record<string, unknown>}} */
export function memoryBackend(initial = {}) {
  const b = {
    stored: structuredClone(initial),
    load: async () => structuredClone(b.stored),
    save: async (/** @type {Record<string, unknown>} */ all) => {
      b.stored = structuredClone(all);
    },
  };
  return b;
}
