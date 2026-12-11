/* The library's pop-up menu (the gift's apps/hifi/lib_ops.js popup). The dialogs that wrote to
   discs and folders (new folder, move, autosort, labels, edit info, remove) went with the vault. */
import { el } from './lib_rows.js';

export function popup(L, ev, items) {
  document.querySelectorAll('.stl-menu').forEach(m => m.remove());
  const m = el('div', 'stl-menu');
  items.forEach(it => { if (it === '-') { m.appendChild(el('hr')); return; } const d = el('div', it.off ? 'off' : '', it.label); if (!it.off) d.addEventListener('click', () => { m.remove(); it.run(); }); m.appendChild(d); });
  L.root.appendChild(m);
  const r = L.root.getBoundingClientRect();
  m.style.left = Math.max(0, Math.min(ev.clientX - r.left, r.width - 200)) + 'px'; m.style.top = Math.max(0, Math.min(ev.clientY - r.top, r.height - m.offsetHeight - 4)) + 'px';
  const gone = e => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', gone, true); } };
  setTimeout(() => document.addEventListener('mousedown', gone, true), 0);
  return m;
}
