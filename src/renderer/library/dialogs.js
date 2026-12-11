/* One small form at a time (edit info, album editor, label, move to folder). It answers
   with the fields that changed, or null. Its buttons and Escape are commands too. */
import { el, cmdButton } from './dom.js';

/** @typedef {{key: string, label: string, value: string, type?: 'text' | 'number', list?: string[], browse?: boolean, mixed?: boolean}} Field */

/** @param {{host: HTMLElement, commands: {run: (id: string, args?: unknown) => unknown}, t: (k: string, p?: any) => string}} o */
export function createDialogs(o) {
  /** @type {{box: HTMLElement, inputs: Map<string, HTMLInputElement>, fields: Field[], done: (v: Record<string, string> | null) => void} | null} */
  let cur = null;

  /** @param {{title: string, fields: Field[], ok: string}} spec @returns {Promise<Record<string, string> | null>} */
  function open(spec) {
    close();
    const box = el('div', 'lb-dialog');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', spec.title);
    const form = el('form');
    form.appendChild(el('h3', null, spec.title));
    /** @type {Map<string, HTMLInputElement>} */
    const inputs = new Map();
    for (const f of spec.fields) {
      const lab = el('label');
      lab.appendChild(el('span', null, f.label));
      const inp = el('input');
      inp.type = f.type || 'text';
      inp.name = f.key;
      inp.value = f.value;
      inp.spellcheck = false;
      if (f.mixed) inp.placeholder = o.t('library:edit.mixed');
      if (f.list?.length) {
        const dl = el('datalist');
        dl.id = `lb-dl-${f.key}`;
        for (const v of f.list) dl.appendChild(new Option(v));
        inp.setAttribute('list', dl.id);
        lab.appendChild(dl);
      }
      lab.appendChild(inp);
      if (f.browse) lab.appendChild(cmdButton(o.commands, o.t('library:edit.browse'), 'library.dialog-browse', f.key));
      form.appendChild(lab);
      inputs.set(f.key, inp);
    }
    const row = el('div', 'acts');
    row.append(cmdButton(o.commands, o.t('library:edit.cancel'), 'library.dialog-close'), cmdButton(o.commands, spec.ok, 'library.dialog-submit', undefined, 'on'));
    form.appendChild(row);
    form.addEventListener('submit', (ev) => (ev.preventDefault(), o.commands.run('library.dialog-submit')));
    /* plain keys stay inside a dialog (keys/index.js), so Escape is heard here */
    form.addEventListener('keydown', (ev) => ev.key === 'Escape' && o.commands.run('library.dialog-close'));
    box.appendChild(form);
    o.host.appendChild(box);
    return new Promise((done) => {
      cur = { box, inputs, fields: spec.fields, done };
      setTimeout(() => inputs.values().next().value?.select(), 0);
    });
  }

  function close() {
    if (!cur) return;
    const c = cur;
    cur = null;
    c.box.remove();
    c.done(null);
  }

  return {
    open,
    close,
    isOpen: () => !!cur,
    /** Answers with the fields whose value changed. */
    submit() {
      if (!cur) return;
      const c = cur;
      /** @type {Record<string, string>} */
      const out = {};
      for (const f of c.fields) {
        const v = /** @type {HTMLInputElement} */ (c.inputs.get(f.key)).value;
        if (v !== f.value) out[f.key] = v;
      }
      cur = null;
      c.box.remove();
      c.done(out);
    },
    /** @param {string} key @param {string} value */
    set(key, value) {
      const i = cur?.inputs.get(key);
      if (i) i.value = value;
    },
  };
}
