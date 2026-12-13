/* The page chrome About and Help share: a modal box over the app with a title bar and a
   Close button, Escape closes, focus goes in and comes back. Styles: palette/overlay.css
   (.ovl, .ovl-box, .ovl-head, .ovl-scroll, .ovl-btn) and ./about.css for the content. */

let cssDone = false;
function loadCss() {
  if (cssDone) return;
  cssDone = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./about.css', import.meta.url).href;
  document.head.append(l);
}

/**
 * @param {{cls: string, title: () => string, closeLabel: () => string, closeCommand: string,
 *   commands: {run: (id: string) => Promise<unknown>}, prepare: () => Promise<unknown>, fill: (body: HTMLElement) => void | Promise<void>}} o
 */
export function createPage(o) {
  const ovl = document.createElement('div');
  ovl.className = `ovl ${o.cls}`;
  ovl.hidden = true;
  const box = document.createElement('div');
  box.className = 'ovl-box page-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.tabIndex = -1;
  const head = document.createElement('div');
  head.className = 'ovl-head';
  const h = document.createElement('h2');
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'ovl-btn';
  close.addEventListener('click', () => void o.commands.run(o.closeCommand));
  head.append(h, close);
  const body = document.createElement('div');
  body.className = 'ovl-scroll page-body';
  box.append(head, body);
  ovl.append(box);
  // ui-only: a press outside the box and Escape close it, as for every overlay
  ovl.addEventListener('mousedown', (e) => void (e.target === ovl && o.commands.run(o.closeCommand)));
  ovl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') (e.stopPropagation(), void o.commands.run(o.closeCommand));
  });
  /** @type {Element | null} */
  let back = null;
  return {
    isOpen: () => !ovl.hidden,
    el: ovl,
    body,
    async open() {
      loadCss();
      await o.prepare();
      if (!ovl.isConnected) document.body.append(ovl);
      if (ovl.hidden) back = document.activeElement;
      h.textContent = o.title();
      close.textContent = o.closeLabel();
      box.setAttribute('aria-label', o.title());
      body.replaceChildren();
      await o.fill(body);
      ovl.hidden = false;
      box.focus();
    },
    close() {
      if (ovl.hidden) return;
      ovl.hidden = true;
      /** @type {HTMLElement | null} */ (back)?.focus?.();
    },
  };
}
