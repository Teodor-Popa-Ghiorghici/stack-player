/* Memory of the app's whole process tree (B23). Electron's getAppMetrics counts shared
   library pages in every process (about 780 MB for an idle app that really needs about
   370) and leaves out the FFmpeg decoders, so the budget would measure the machine's
   shared libraries. Here: Linux PSS (shared pages split between their users), Windows
   private bytes (Win32_Process.PrivatePageCount), summed over every descendant of the
   app's main process, decoders included. */
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

/** @typedef {{pid: number, ppid: number, bytes: number}} Proc */

/** The root and everything below it. @param {Proc[]} procs @param {number} root @returns {Proc[]} */
export function subtree(procs, root) {
  /** @type {Map<number, Proc[]>} */
  const kids = new Map();
  for (const p of procs) kids.set(p.ppid, [...(kids.get(p.ppid) || []), p]);
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const out = [];
  const seen = new Set();
  const stack = [root];
  while (stack.length) {
    const pid = /** @type {number} */ (stack.pop());
    if (seen.has(pid)) continue;
    seen.add(pid);
    const me = byPid.get(pid);
    if (me) out.push(me);
    for (const k of kids.get(pid) || []) stack.push(k.pid);
  }
  return out;
}

/** The parent id from a /proc/<pid>/stat line (the command name may hold spaces and brackets). @param {string} stat */
export const parentOf = (stat) => Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);

/** @returns {Proc[]} */
function linux() {
  /** @type {Proc[]} */
  const out = [];
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const ppid = parentOf(readFileSync(`/proc/${d}/stat`, 'utf8'));
      const pss = /Pss:\s+(\d+) kB/.exec(readFileSync(`/proc/${d}/smaps_rollup`, 'utf8'));
      out.push({ pid: Number(d), ppid, bytes: pss ? Number(pss[1]) * 1024 : 0 });
    } catch {
      /* the process ended, or is not ours to read */
    }
  }
  return out;
}

/** @returns {Proc[]} */
function windows() {
  const ps =
    'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $($_.PrivatePageCount)" }';
  const text = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
    encoding: 'utf8',
    timeout: 30000,
  });
  return text
    .split(/\r?\n/)
    .map((l) => l.trim().split(' ').map(Number))
    .filter((a) => a.length === 3 && a.every(Number.isFinite))
    .map(([pid, ppid, bytes]) => ({ pid, ppid, bytes }));
}

/** @returns {Proc[]} every process on the machine with its parent and private memory */
export const snapshot = () => (process.platform === 'win32' ? windows() : linux());

/** Private memory of the app and everything it started, in MB. @param {number} rootPid */
export function treeMemoryMb(rootPid) {
  const tree = subtree(snapshot(), rootPid);
  return { mb: tree.reduce((s, p) => s + p.bytes, 0) / 1048576, processes: tree.length };
}
