/* window.__stack, installed by the renderer only when the app runs with STACK_TEST=1.
   Observe (B03), listen (B04) and every e2e spec drive the app through this, never
   through pixels. B00 gives ready/state/run/clock/perf; tap.* are stubs B04 completes. */

/**
 * @typedef {object} TestHook
 * @property {Promise<true>} ready
 * @property {() => Record<string, unknown>} state       JSON-safe snapshot
 * @property {(id: string, args?: unknown) => Promise<unknown>} run   runs a command
 * @property {() => number} clock
 * @property {() => {marks: Record<string, number>, commands: {id: string, ms: number}[]}} perf
 * @property {{start: (opts?: {seconds?: number}) => Promise<void>, stop: () => Promise<{sampleRate: number, channels: Float32Array[]}>}} tap
 * @property {() => string[]} [commandIds]   registered command ids, sorted (observe tour, B03)
 */

/**
 * @param {{
 *   ready: Promise<unknown>,
 *   commands: import('./commands.js').Commands,
 *   engine: import('./engine.js').Engine,
 *   state: () => Record<string, unknown>,
 * }} deps
 * @returns {TestHook}
 */
export function createTestHook({ ready, commands, engine, state }) {
  /** @type {{id: string, ms: number}[]} */
  const ran = [];
  commands.events.on('ran', (e) => {
    ran.push({ id: e.id, ms: e.ms });
    if (ran.length > 500) ran.shift();
  });
  return {
    ready: ready.then(() => /** @type {true} */ (true)),
    state: () =>
      JSON.parse(
        JSON.stringify({
          engine: engine.state(),
          pos: engine.clock(),
          commands: commands.list().length,
          ...state(),
        }),
      ),
    run: (id, args) => commands.run(id, args),
    commandIds: () => commands.list().map((c) => c.id),
    clock: () => engine.clock(),
    perf() {
      /** @type {Record<string, number>} */
      const marks = {};
      if (typeof performance !== 'undefined')
        for (const m of performance.getEntriesByType('mark')) marks[m.name] = m.startTime;
      return { marks, commands: [...ran] };
    },
    tap: {
      start: async () => {
        throw new Error('tap is not implemented yet (B04)');
      },
      stop: async () => {
        throw new Error('tap is not implemented yet (B04)');
      },
    },
  };
}
