/* A paged view of a long list: rows are fetched a page at a time as they scroll into
   view and kept in a small LRU, so 100,000 rows never cross IPC at once. A reset (new
   sort, filter or a library change) bumps a generation; answers for an older one drop. */

/**
 * @template T
 * @typedef {object} Pager
 * @property {(i: number) => T | undefined} get     the row if loaded; asks for its page if not
 * @property {(start: number, end: number) => Promise<void>} ensure
 * @property {(start: number, end: number) => Promise<T[]>} slice   loads and returns rows
 * @property {() => number} total   -1 until the first page arrives
 * @property {() => Promise<void>} ready   the first page
 * @property {() => void} reset
 * @property {(fn: () => void) => () => void} onChange
 */

/**
 * @template T
 * @param {{fetch: (offset: number, limit: number) => Promise<{items: T[], total: number}>,
 *   pageSize?: number, maxPages?: number}} o
 * @returns {Pager<T>}
 */
export function createPager(o) {
  const size = o.pageSize || 200;
  const max = Math.max(4, o.maxPages || 60);
  /** @type {Map<number, T[]>} */
  const pages = new Map();
  /** @type {Map<number, Promise<void>>} */
  const loading = new Map();
  /** @type {Set<() => void>} */
  const subs = new Set();
  let total = -1;
  let gen = 0;
  /** @type {Promise<void>} */
  let first = Promise.resolve();

  const notify = () => subs.forEach((fn) => fn());

  /** @param {number} p */
  function load(p) {
    let l = loading.get(p);
    if (l) return l;
    if (pages.has(p)) return Promise.resolve();
    const g = gen;
    l = o.fetch(p * size, size).then(
      (res) => {
        if (g !== gen) return;
        loading.delete(p);
        pages.set(p, res.items);
        total = res.total;
        /* Map keeps insertion order: the oldest page goes first */
        while (pages.size > max) pages.delete(/** @type {number} */ (pages.keys().next().value));
        notify();
      },
      () => {
        if (g === gen) loading.delete(p);
      },
    );
    loading.set(p, l);
    return l;
  }

  /** @param {number} p */
  const touch = (p) => {
    const v = pages.get(p);
    if (v) pages.delete(p), pages.set(p, v);
    return v;
  };

  /** @type {Pager<T>} */
  const pager = {
    get(i) {
      const p = Math.floor(i / size);
      const v = touch(p);
      if (!v) void load(p);
      return v?.[i - p * size];
    },
    async ensure(start, end) {
      const ps = [];
      for (let p = Math.floor(start / size); p <= Math.floor(Math.max(start, end - 1) / size); p++) ps.push(load(p));
      await Promise.all(ps);
    },
    async slice(start, end) {
      await pager.ensure(start, end);
      /** @type {T[]} */
      const out = [];
      for (let i = start; i < Math.min(end, total < 0 ? end : total); i++) {
        const v = pager.get(i);
        if (v !== undefined) out.push(v);
      }
      return out;
    },
    total: () => total,
    ready: () => first,
    reset() {
      gen++;
      pages.clear();
      loading.clear();
      total = -1;
      first = load(0);
    },
    onChange(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
  first = load(0);
  return pager;
}
