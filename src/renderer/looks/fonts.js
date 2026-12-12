/* B26 fonts per role: the chosen families as one style element after the theme's, and the
   small form that picks them (a name per role; the list offers common installed faces). */
import { ROLES, fontCss, COMMON_FONTS as COMMON } from '../../shared/looks/fonts.js';


/** @param {{t: (k: string, p?: any) => string, commands: {run: (id: string, args?: unknown) => unknown}}} o */
export function createFonts(o) {
  const style = document.head.appendChild(document.createElement('style'));
  style.id = 'looks-fonts';
  /** @type {HTMLElement | null} */
  let root = null;
  /** @type {Map<string, HTMLInputElement>} */
  const inputs = new Map();
  /** @param {string} cls @param {string} text @param {string} cmd */
  const button = (cls, text, cmd) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    b.addEventListener('click', () => o.commands.run(cmd));
    return b;
  };
  return {
    /** @param {Record<string, string>} fonts */
    apply: (fonts) => void (style.textContent = fontCss(fonts)),
    isOpen: () => !!root,
    /** @param {Record<string, string>} fonts */
    open(fonts) {
      root?.remove();
      root = document.body.appendChild(document.createElement('div'));
      root.className = 'lk-veil';
      const card = root.appendChild(document.createElement('div'));
      card.className = 'lk-card';
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      card.addEventListener('keydown', (ev) => ev.key === 'Escape' && o.commands.run('looks.fonts-close'));
      const h = card.appendChild(document.createElement('h2'));
      h.id = 'lk-fonts-h';
      h.textContent = o.t('looks:fonts.title');
      card.setAttribute('aria-labelledby', h.id);
      const dl = card.appendChild(document.createElement('datalist'));
      dl.id = 'lk-font-list';
      for (const f of COMMON) dl.appendChild(new Option(f));
      inputs.clear();
      for (const r of ROLES) {
        const lab = card.appendChild(document.createElement('label'));
        lab.append(o.t(`looks:fonts.${r}`));
        const inp = lab.appendChild(document.createElement('input'));
        inp.value = fonts[r] || '';
        inp.placeholder = o.t('looks:fonts.theme');
        inp.setAttribute('list', dl.id);
        inp.spellcheck = false;
        inputs.set(r, inp);
      }
      const bar = card.appendChild(document.createElement('div'));
      bar.className = 'lk-bar';
      bar.append(button('', o.t('looks:act.reset'), 'looks.fonts-reset'), button('', o.t('looks:act.cancel'), 'looks.fonts-close'), button('on', o.t('looks:act.save'), 'looks.fonts-save'));
      /** @type {HTMLInputElement} */ (inputs.get('ui')).focus();
    },
    values: () => Object.fromEntries([...inputs].map(([k, i]) => [k, i.value.trim()])),
    close() {
      root?.remove();
      root = null;
    },
  };
}
