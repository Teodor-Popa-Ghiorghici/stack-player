/* The contact sheet page: a fixed-width grid of screenshots with captions, so one image
   shows a reviewer the whole run. Rendered by sheet/main.cjs in a throwaway window. */

export const SHEET_WIDTH = 1280;
const COLS = 3;

/** @param {string} s */
const esc = (s) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] || c);

/**
 * @param {{title: string, items: {src: string, caption: string, flag?: string}[]}} o
 *   src is a file URL; flag marks a diff ("changed") or a failing step
 */
export function sheetHtml({ title, items }) {
  const cells = items
    .map(
      (it) => `<figure${it.flag ? ' class="flag"' : ''}><img src="${esc(it.src)}" alt="">
<figcaption>${esc(it.caption)}${it.flag ? ` <b>${esc(it.flag)}</b>` : ''}</figcaption></figure>`,
    )
    .join('\n');
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; style-src 'unsafe-inline'">
<style>
html{overflow:hidden}
body{margin:0;padding:16px;width:${SHEET_WIDTH - 32}px;background:#1b1b1b;color:#ddd;font:13px system-ui,sans-serif}
h1{font-size:16px;margin:0 0 12px}
main{display:grid;grid-template-columns:repeat(${COLS},1fr);gap:12px}
figure{margin:0;background:#262626;border:2px solid #262626;border-radius:4px;overflow:hidden}
figure.flag{border-color:#e0443e}
img{display:block;width:100%}
figcaption{padding:6px 8px;word-break:break-all}
b{color:#ff6b66}
</style></head><body><h1>${esc(title)}</h1><main>
${cells || '<p>no screenshots</p>'}
</main></body></html>`;
}
