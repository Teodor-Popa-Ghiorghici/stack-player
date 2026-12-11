/* Watches library roots while the app runs. File events are noisy (a copy fires dozens),
   so changes are gathered per root and a rescan of that root runs once things go quiet.
   The rescan's size+mtime check makes it cheap; move pairing happens inside it. */
import { watch } from 'node:fs';

/**
 * @param {(root: string) => void} onQuiet
 * @param {number} [delay] ms of quiet before a rescan
 */
export function createWatcher(onQuiet, delay = 1500) {
  /** @type {Map<string, import('node:fs').FSWatcher>} */
  const watchers = new Map();
  /** @type {Map<string, ReturnType<typeof setTimeout>>} */
  const timers = new Map();

  /** @param {string} root */
  function poke(root) {
    clearTimeout(timers.get(root));
    timers.set(
      root,
      setTimeout(() => {
        timers.delete(root);
        onQuiet(root);
      }, delay),
    );
  }

  return {
    /** @param {string[]} roots */
    set(roots) {
      for (const [r, w] of watchers)
        if (!roots.includes(r)) {
          w.close();
          watchers.delete(r);
        }
      for (const r of roots) {
        if (watchers.has(r)) continue;
        try {
          const w = watch(r, { recursive: true, persistent: false }, () => poke(r));
          w.on('error', () => {
            w.close();
            watchers.delete(r);
          });
          watchers.set(r, w);
        } catch {
          /* missing or unwatchable root (unplugged drive): the next manual scan covers it */
        }
      }
    },
    /** @param {string} root */
    poke,
    close() {
      for (const w of watchers.values()) w.close();
      watchers.clear();
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    },
    watching: () => [...watchers.keys()],
  };
}
