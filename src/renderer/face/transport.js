/* The face's transport, in the gift's words (toggle, stop, skip, seek, play a row), sent
   to the engine contract. Next and previous stay inside the folder the disc is in, as
   they did in the gift: the queue is the folder (or the list the disc was played from). */

/** @typedef {import('../../contracts/engine.js').Engine} Engine */

/** @param {Record<string, any>} S @param {Engine} engine @param {() => number[]} view */
export function createTransport(S, engine, view) {
  /** @param {number} i */
  const siblings = (i) => {
    const f = S.list[i].folder || null,
      out = [];
    S.list.forEach((t, j) => {
      if ((t.folder || null) === f) out.push(j);
    });
    return out;
  };
  /** @param {number[]} idxs */
  const tracksOf = (idxs) => idxs.map((i) => S.list[i].track);

  /** Plays disc i, with `order` (disc indices) as the queue when it holds i. @param {number} i @param {number[]} [order] */
  async function playAt(i, order) {
    if (!S.list[i]) return;
    const idxs = order && order.indexOf(i) >= 0 ? order : siblings(i);
    S.touched = true;
    await engine.queue.set(tracksOf(idxs), idxs.indexOf(i));
    await engine.play();
  }
  async function toggle() {
    if (!S.list.length) return;
    if (engine.state() === 'playing' || engine.willPlay?.()) return engine.pause();
    if (engine.current()) return engine.play();
    const v = view();
    if (v.length) return playAt(v[0], v);
  }
  function stop() {
    engine.pause();
    engine.seek(0);
  }
  /** @param {number} d */
  const skip = (d) => (d > 0 ? engine.queue.next() : engine.queue.prev());
  /** @param {number} t */
  const seek = (t) => engine.seek(t);
  return { playAt, toggle, stop, skip, seek, tracksOf };
}
