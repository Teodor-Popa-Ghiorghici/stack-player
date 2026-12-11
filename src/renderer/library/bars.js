/* The bars around the main area: search and sort along the top, what is picked along the
   bottom, the undo note, scan progress, and the playing track. */
import { el, cmdButton } from './dom.js';
import { clock } from '../../shared/library-view/album.js';

const SORTS = ['artist', 'album', 'title', 'year', 'added', 'duration'];

/**
 * @param {{top: HTMLElement, bottom: HTMLElement, commands: {run: (id: string, args?: unknown) => unknown},
 *   t: (k: string, p?: any) => string}} o
 */
export function createBars(o) {
  const { commands, t } = o;
  /* ---- top ---- */
  const q = el('input', 'lb-q');
  q.type = 'search';
  q.spellcheck = false;
  q.placeholder = t('library:search.placeholder');
  q.setAttribute('aria-label', t('library:search.label'));
  q.addEventListener('input', () => commands.run('library.search', q.value));
  q.addEventListener('keydown', (ev) => !ev.isComposing && commands.run('library.search-key', ev.key));
  const sort = el('select', 'lb-sort');
  sort.setAttribute('aria-label', t('library:sort.label'));
  for (const s of SORTS) sort.appendChild(new Option(t(`library:sort.${s}`), s));
  sort.addEventListener('change', () => commands.run('library.sort', sort.value));
  const dir = cmdButton(commands, '▲', 'library.reverse');
  dir.title = t('library:sort.reverse');
  const status = el('span', 'lb-status');
  o.top.append(
    q,
    sort,
    dir,
    cmdButton(commands, t('library:act.columns'), 'library.columns-menu'),
    status,
    el('span', 'sp'),
    cmdButton(commands, t('library:act.addFolder'), 'library.add-folder'),
    cmdButton(commands, t('library:act.import'), 'library.import'),
  );

  /* ---- bottom: picked, undo, now playing ---- */
  const picked = el('div', 'lb-sel');
  const note = el('div', 'lb-note');
  note.setAttribute('role', 'status');
  const now = el('div', 'lb-now');
  o.bottom.append(picked, note, now);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let noteTimer;

  return {
    q,
    /** @param {{sort: string, desc: boolean, sortable: boolean}} s */
    setSort(s) {
      sort.value = s.sort;
      sort.disabled = !s.sortable;
      dir.disabled = !s.sortable;
      dir.textContent = s.desc ? '▼' : '▲';
    },
    /** @param {number} n */
    setPicked(n) {
      picked.hidden = !n;
      if (!n) return picked.replaceChildren();
      picked.replaceChildren(
        el('b', null, t('library:sel.count', { count: n })),
        cmdButton(commands, t('library:act.play'), 'library.play', undefined, 'on'),
        cmdButton(commands, t('library:act.playNext'), 'library.play-next'),
        cmdButton(commands, t('library:act.queue'), 'library.queue'),
        cmdButton(commands, t('library:act.editInfo'), 'library.edit-info'),
        cmdButton(commands, t('library:act.label'), 'library.label'),
        cmdButton(commands, t('library:act.moveTo'), 'library.move-to-folder'),
        el('span', 'sp'),
        cmdButton(commands, '✕', 'library.clear-selection'),
      );
    },
    /** A short note; with undo, an Undo button beside it. @param {string} text @param {boolean} [undo] */
    say(text, undo) {
      clearTimeout(noteTimer);
      note.replaceChildren(el('span', null, text));
      if (undo) note.appendChild(cmdButton(commands, t('library:act.undo'), 'library.undo', undefined, 'on'));
      note.hidden = false;
      noteTimer = setTimeout(() => (note.hidden = true), undo ? 10000 : 4000);
    },
    /** @param {{done: number, total: number, phase?: string} | null} p */
    scan(p) {
      status.textContent = p && p.phase !== 'finish' ? t('library:scan.progress', { done: p.done, total: p.total }) : '';
    },
    /** @param {import('../../contracts/library.js').Track | null} tr @param {boolean} playing @param {number} pos */
    now(tr, playing, pos) {
      const key = `${tr?.id}|${playing}`;
      if (now.dataset.key !== key) {
        now.dataset.key = key;
        now.replaceChildren(
          cmdButton(commands, '|◄', 'player.prev'),
          cmdButton(commands, playing ? '||' : '▶', 'player.toggle', undefined, 'on'),
          cmdButton(commands, '►|', 'player.next'),
          el('b', null, tr ? tr.title : t('library:now.none')),
          el('i', null, tr ? [tr.artist, tr.album].filter(Boolean).join(' · ') : ''),
          el('span', 'tm'),
        );
      }
      const tm = now.querySelector('.tm');
      if (tm) tm.textContent = tr ? `${clock(pos)} / ${clock(tr.duration)}` : '';
    },
  };
}
