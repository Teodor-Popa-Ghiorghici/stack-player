/* Typed event bus. FINAL (B00). Listeners run synchronously in registration order;
   a throwing listener is reported through onError and never stops the others. */

/**
 * @template {Record<string, unknown>} M  map of event name -> payload type
 * @typedef {object} Bus
 * @property {<K extends keyof M>(name: K, fn: (payload: M[K]) => void) => () => void} on  returns an off function
 * @property {<K extends keyof M>(name: K, fn: (payload: M[K]) => void) => void} off
 * @property {<K extends keyof M>(name: K, fn: (payload: M[K]) => void) => () => void} once
 * @property {<K extends keyof M>(name: K, payload: M[K]) => void} emit
 * @property {(name?: keyof M) => number} count  listeners, for leak checks
 */

/**
 * @template {Record<string, unknown>} [M=Record<string, any>]
 * @param {{onError?: (err: unknown, name: string) => void}} [opts]
 * @returns {Bus<M>}
 */
export function createBus(opts = {}) {
  /** @type {Map<keyof M, Set<(p: any) => void>>} */
  const map = new Map();
  const onError = opts.onError || ((err) => console.error(err));

  /** @type {Bus<M>} */
  const bus = {
    on(name, fn) {
      let set = map.get(name);
      if (!set) map.set(name, (set = new Set()));
      set.add(fn);
      return () => bus.off(name, fn);
    },
    off(name, fn) {
      const set = map.get(name);
      if (set && set.delete(fn) && set.size === 0) map.delete(name);
    },
    once(name, fn) {
      const off = bus.on(name, (p) => {
        off();
        fn(p);
      });
      return off;
    },
    emit(name, payload) {
      const set = map.get(name);
      if (!set) return;
      for (const fn of [...set]) {
        try {
          fn(payload);
        } catch (err) {
          onError(err, String(name));
        }
      }
    },
    count(name) {
      if (name !== undefined) return map.get(name)?.size || 0;
      let n = 0;
      for (const s of map.values()) n += s.size;
      return n;
    },
  };
  return bus;
}
