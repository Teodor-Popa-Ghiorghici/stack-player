/* The play queue (pure): order, position, history, repeat and no-repeat shuffle. What
   plays next is decided once and kept (the gift's keep.js lesson): the engine preloads
   exactly the track that will really come, and a re-roll never swaps it under the
   preload. Any change to the queue or the modes forgets the decision. */

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {'off' | 'all' | 'one'} Repeat */
/** @typedef {{track: Track, key: number}} Entry */

/** @param {{random?: () => number}} [o] */
export function createQueue(o = {}) {
  const random = o.random || Math.random;
  /** @type {Entry[]} */
  let items = [];
  /** @type {Entry | null} */
  let cur = null;
  /** @type {Entry[]} played entries, newest last (shuffle's way back) */
  let history = [];
  /** @type {Set<Entry>} not yet played in this shuffle round */
  let bag = new Set();
  /** @type {Entry | null | undefined} undefined: not decided */
  let decided = undefined;
  /** @type {Repeat} */
  let repeat = 'off';
  let shuffle = false;
  let keys = 0;

  const wrap = (/** @type {Track[]} */ ts) => ts.map((track) => ({ track, key: ++keys }));
  const forget = () => {
    decided = undefined;
  };
  const refill = () => {
    bag = new Set(items.filter((e) => e !== cur));
  };
  const index = () => (cur ? items.indexOf(cur) : -1);

  /** @returns {Entry | null} */
  function decide() {
    if (!items.length) return null;
    if (repeat === 'one' && cur) return cur;
    if (shuffle) {
      if (!bag.size && repeat === 'all') refill();
      const pool = [...bag].filter((e) => e !== cur);
      return pool.length ? pool[Math.floor(random() * pool.length)] : null;
    }
    const i = index() + 1;
    if (i < items.length) return items[i];
    return repeat === 'all' ? items[0] : null;
  }

  /** @param {Entry | null} e */
  function goTo(e) {
    if (!e) return -1;
    if (cur && cur !== e) history.push(cur);
    if (history.length > 500) history = history.slice(-500);
    cur = e;
    bag.delete(e);
    forget();
    return items.indexOf(e);
  }

  return {
    list: () => items.map((e) => e.track),
    index,
    current: () => cur?.track ?? null,
    /** @param {Track[]} tracks @param {number} [start] */
    set(tracks, start = 0) {
      items = wrap(tracks);
      history = [];
      cur = items.length ? items[Math.max(0, Math.min(start, items.length - 1))] : null;
      refill();
      forget();
      return index();
    },
    /** @param {Track[]} tracks @param {number} [at] */
    add(tracks, at = items.length) {
      const es = wrap(tracks);
      items.splice(Math.max(0, Math.min(at, items.length)), 0, ...es);
      es.forEach((e) => bag.add(e));
      if (!cur && items.length) cur = items[0];
      forget();
    },
    /** Right after the current track; in shuffle too (it is what "next" means). @param {Track[]} tracks */
    playNext(tracks) {
      const es = wrap(tracks);
      items.splice(index() + 1, 0, ...es);
      es.forEach((e) => bag.add(e));
      if (!cur && items.length) cur = items[0];
      forget();
      /* shuffle honours play-next by deciding it now */
      if (shuffle && es.length) decided = es[0];
    },
    /** @param {number} i */
    remove(i) {
      const e = items[i];
      if (!e) return;
      items.splice(i, 1);
      bag.delete(e);
      history = history.filter((h) => h !== e);
      if (cur === e) cur = items[Math.min(i, items.length - 1)] || null;
      forget();
    },
    /** @param {number} from @param {number} to */
    move(from, to) {
      if (!items[from] || to < 0 || to >= items.length) return;
      const [e] = items.splice(from, 1);
      items.splice(to, 0, e);
      forget();
    },
    /** What plays when this track ends (-1: nothing). Decided once. */
    peekNext() {
      if (decided === undefined || (decided && !items.includes(decided))) decided = decide();
      return decided ? items.indexOf(decided) : -1;
    },
    /** The track ended: move on to what was decided. */
    advance() {
      const i = this.peekNext();
      return i < 0 ? -1 : goTo(items[i]);
    },
    /** The user pressed next: like advance, but the end of the queue wraps round. */
    next() {
      const i = this.peekNext();
      if (i >= 0 && items[i] !== cur) return goTo(items[i]);
      if (!items.length) return -1;
      if (shuffle) {
        refill();
        forget();
        const e = decide();
        return goTo(e || cur);
      }
      return goTo(items[(index() + 1) % items.length]);
    },
    /** Back: the shuffle history, else the previous row (wrapping). */
    prev() {
      if (!items.length) return -1;
      if (shuffle && history.length) {
        const e = /** @type {Entry} */ (history.pop());
        if (cur) bag.add(cur);
        cur = e;
        forget();
        return items.indexOf(e);
      }
      return goTo(items[(index() - 1 + items.length) % items.length]);
    },
    /** @param {number} i */
    jump: (i) => (items[i] ? goTo(items[i]) : -1),
    /** @param {Repeat} r */
    setRepeat(r) {
      repeat = r;
      forget();
    },
    /** @param {boolean} on */
    setShuffle(on) {
      if (on === shuffle) return;
      shuffle = on;
      refill();
      forget();
    },
    modes: () => ({ repeat, shuffle }),
  };
}

/**
 * True when b follows a on the same album, in track order: the join stays gapless even
 * with a crossfade set (a live album or a DJ mix must not fade between its tracks).
 * @param {Track | null | undefined} a @param {Track | null | undefined} b
 */
export function albumInOrder(a, b) {
  if (!a || !b || !a.album || a.album !== b.album) return false;
  if ((a.albumArtist || a.artist) !== (b.albumArtist || b.artist)) return false;
  if (!a.trackNo || !b.trackNo) return false;
  const da = a.discNo || 1, db = b.discNo || 1;
  return (db === da && b.trackNo === a.trackNo + 1) || (db === da + 1 && b.trackNo === 1);
}
