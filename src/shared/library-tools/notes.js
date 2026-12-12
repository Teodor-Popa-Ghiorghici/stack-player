/* Liner notes (B26): a notes field per album, shown like a CD booklet. Text is plain; the
   booklet splits it into pages at blank lines, about 900 characters a page. */

export const MAX_NOTES = 20000;
export const PAGE_CHARS = 900;

/** @param {unknown} s */
export const cleanNotes = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim().slice(0, MAX_NOTES);

/** @param {string} text @returns {string[]} */
export function bookletPages(text) {
  const paras = cleanNotes(text).split(/\n{2,}/).filter(Boolean);
  /** @type {string[]} */
  const pages = [];
  let cur = '';
  for (const p of paras) {
    if (cur && cur.length + p.length + 2 > PAGE_CHARS) (pages.push(cur), (cur = ''));
    cur = cur ? `${cur}\n\n${p}` : p;
    while (cur.length > PAGE_CHARS * 1.5) {
      const cut = cur.lastIndexOf(' ', PAGE_CHARS) > 0 ? cur.lastIndexOf(' ', PAGE_CHARS) : PAGE_CHARS;
      pages.push(cur.slice(0, cut).trim());
      cur = cur.slice(cut).trim();
    }
  }
  if (cur) pages.push(cur);
  return pages;
}
