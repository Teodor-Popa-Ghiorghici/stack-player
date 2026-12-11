/* The sources down the side: the library's views, the track-list sources (favourites,
   recently added, most played, up next), labels and library folders. Rows dragged from
   the main area drop on Up next (queue them) or on a label (label them). */
import { el } from './dom.js';
import { VIEWS, SOURCES, EXTRA_DROPS, splitId } from './places.js';

/** B16: sidebar sections other areas add, drawn above the library's ('top') or below ('end') */
/** @type {{at: 'top' | 'end', render: () => Promise<HTMLElement[]>}[]} */
export const EXTRA_SIDE = [];

/**
 * @param {{host: HTMLElement, commands: {run: (id: string, args?: unknown) => unknown},
 *   t: (k: string, p?: any) => string, lib: () => import('../../contracts/library.js').Library,
 *   queued: () => number, current: () => string}} o
 */
export function createSide(o) {
  const { commands } = o;
  const root = el('nav', 'lb-side');
  o.host.appendChild(root);
  /** @param {string} id @param {string} label @param {number | null} [count] */
  const entry = (id, label, count) => {
    const d = el('div', 'lb-src');
    d.dataset.place = id;
    d.setAttribute('role', 'button');
    d.appendChild(el('span', 'nm', label));
    if (count != null) d.appendChild(el('span', 'ct', String(count)));
    d.title = label;
    return d;
  };
  /** @param {string} key */
  const heading = (key) => el('h4', null, o.t(`library:side.${key}`));

  let gen = 0;
  /** @type {string[]} the library folders, as the sidebar last read them */
  let rootPaths = [];
  async function render() {
    const g = ++gen;
    const lib = o.lib();
    const [labels, roots, extra] = await Promise.all([lib.facets ? lib.facets('label').catch(() => []) : [], lib.folders().catch(() => []),
      Promise.all(EXTRA_SIDE.map((x) => x.render().catch(() => [])))]);
    if (g !== gen) return;
    rootPaths = roots.map((f) => f.path);
    const kids = [...EXTRA_SIDE.flatMap((x, i) => (x.at === 'top' ? extra[i] : [])), heading('library'), ...VIEWS.map((v) => entry(v, o.t(`library:place.${v}`)))];
    kids.push(heading('sources'), ...SOURCES.map((s) => entry(s, o.t(`library:place.${s}`), s === 'queue' ? o.queued() : null)));
    if (labels.length) kids.push(heading('labels'), ...labels.map((l) => entry(`label:${l.key}`, l.name, l.trackCount)));
    if (roots.length) kids.push(heading('folders'), ...roots.map((f) => entry(`folder:${f.path}`, f.path.slice(f.path.lastIndexOf('/') + 1) || f.name, f.trackCount)));
    kids.push(...EXTRA_SIDE.flatMap((x, i) => (x.at === 'end' ? extra[i] : [])));
    root.replaceChildren(...kids);
    mark();
  }
  function mark() {
    const cur = o.current();
    for (const n of root.querySelectorAll('.lb-src')) n.classList.toggle('on', /** @type {HTMLElement} */ (n).dataset.place === cur);
  }
  /** @param {Event} ev */
  const placeOf = (ev) => /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (ev.target).closest?.('.lb-src'))?.dataset.place;
  const droppable = (/** @type {string | undefined} */ p) => !!p && (p === 'queue' || p.startsWith('label:') || EXTRA_DROPS.has(splitId(p)[0]));
  root.addEventListener('click', (ev) => placeOf(ev) && commands.run('library.show', placeOf(ev)));
  root.addEventListener('dragover', (ev) => {
    if (droppable(placeOf(ev))) ev.preventDefault();
  });
  root.addEventListener('drop', (ev) => commands.run('library.drop', placeOf(ev)));
  return { root, render, mark, roots: () => rootPaths };
}
