/* B16: the smart playlist rule builder: name; match all or any; rows of field, operator
   and value; limit; sort. A live count shows what the rules select while they are
   edited (the same translator the list uses). Every control runs `playlists.builder`. */
import { el, cmdButton } from '../library/dom.js';
import { FIELDS, FIELD_IDS, OPS, SORT_IDS } from '../../shared/smart-rules/fields.js';
import { emptyRules, incomplete, cleanRules } from '../../shared/smart-rules/translate.js';

/** @typedef {import('../../shared/smart-rules/translate.js').SmartRules} SmartRules */
/** @typedef {import('../../shared/smart-rules/translate.js').Rule} Rule */
/** @typedef {import('./index.js').PlaylistsCtx} PlaylistsCtx */

/** @param {PlaylistsCtx} P */
export function createBuilder(P) {
  const { t, commands } = P;
  /** @type {{box: HTMLElement, name: string, rules: SmartRules, done: (v: {name: string, rules: SmartRules} | null) => void, count: HTMLElement} | null} */
  let cur = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {string[]} */
  let labels = [];

  /** @param {string} type @param {string} op */
  const inputType = (type, op) => (type === 'date' && (op === 'before' || op === 'after') ? 'date' : type === 'text' || type === 'set' ? 'text' : 'number');
  /** A control whose change runs the builder command. @param {HTMLInputElement | HTMLSelectElement} c @param {Record<string, unknown>} a */
  const wire = (c, a) => {
    c.addEventListener(c.tagName === 'SELECT' || c.type === 'checkbox' ? 'change' : 'input', () => commands.run('playlists.builder', { ...a, value: c.type === 'checkbox' ? /** @type {HTMLInputElement} */ (c).checked : c.value }));
    return c;
  };
  /** @param {string[]} ids @param {string} prefix @param {string} value */
  const select = (ids, prefix, value) => {
    const s = el('select');
    for (const id of ids) s.appendChild(new Option(t(`${prefix}${id}`), id));
    s.value = value;
    return s;
  };
  /** @param {string} value @param {string} type @param {string} label */
  const input = (value, type, label) => {
    const i = el('input');
    i.type = type;
    i.value = value;
    i.spellcheck = false;
    i.setAttribute('aria-label', label);
    if (type === 'number') i.step = 'any';
    return i;
  };

  function draw() {
    if (!cur) return;
    const c = cur;
    const form = el('form');
    form.addEventListener('submit', (ev) => (ev.preventDefault(), commands.run('playlists.builder', { act: 'save' })));
    form.addEventListener('keydown', (ev) => ev.key === 'Escape' && commands.run('playlists.builder', { act: 'cancel' }));
    form.appendChild(el('h3', null, t('playlists:builder.title')));
    const nm = el('label');
    nm.append(el('span', null, t('playlists:ask.name')), wire(input(c.name, 'text', t('playlists:ask.name')), { act: 'name' }));
    form.appendChild(nm);
    const match = el('div', 'pl-match');
    match.append(el('span', null, t('playlists:builder.match')), wire(select(['all', 'any'], 'playlists:builder.', c.rules.match), { act: 'match' }), el('span', null, t('playlists:builder.of')));
    form.appendChild(match);
    const bad = new Set(incomplete(c.rules).map((p) => p.join('.')));
    c.rules.rules.forEach((r, i) => {
      const row = el('div', 'pl-rule');
      if ('rules' in r) {
        row.append(el('span', null, t('playlists:builder.group', { count: r.rules.length })), cmdButton(commands, '×', 'playlists.builder', { act: 'remove', i }));
        form.appendChild(row);
        return;
      }
      const rule = /** @type {Rule} */ (r);
      const f = FIELDS[rule.field] || FIELDS.title;
      row.classList.toggle('bad', bad.has(String(i)));
      row.append(
        wire(select(FIELD_IDS, 'playlists:field.', rule.field), { act: 'field', i }),
        wire(select(OPS[f.type], 'playlists:op.', rule.op), { act: 'op', i }),
        wire(input(String(rule.value ?? ''), inputType(f.type, rule.op), t('playlists:builder.value')), { act: 'value', i }),
      );
      if (f.type === 'set') {
        const dl = el('datalist');
        dl.id = `pl-labels-${i}`;
        for (const l of labels) dl.appendChild(new Option(l));
        row.lastElementChild?.setAttribute('list', dl.id);
        row.appendChild(dl);
      }
      if (rule.op === 'between') row.append(el('span', null, t('playlists:builder.and')), wire(input(String(rule.value2 ?? ''), 'number', t('playlists:builder.value')), { act: 'value2', i }));
      if (f.type === 'date' && (rule.op === 'inLast' || rule.op === 'notInLast')) row.append(el('span', null, t('playlists:builder.days')));
      row.appendChild(cmdButton(commands, '×', 'playlists.builder', { act: 'remove', i }, 'x'));
      form.appendChild(row);
    });
    form.appendChild(cmdButton(commands, t('playlists:builder.add'), 'playlists.builder', { act: 'add' }));
    const opts = el('div', 'pl-opts');
    const desc = el('input');
    desc.type = 'checkbox';
    desc.checked = !!c.rules.desc;
    const dl = el('label', 'pl-desc');
    dl.append(wire(desc, { act: 'desc' }), el('span', null, t('playlists:builder.desc')));
    opts.append(
      el('span', null, t('playlists:builder.limit')), wire(input(c.rules.limit ? String(c.rules.limit) : '', 'number', t('playlists:builder.limit')), { act: 'limit' }),
      el('span', null, t('playlists:builder.sort')), wire(select(SORT_IDS, 'playlists:sort.', c.rules.sort || 'artist'), { act: 'sort' }), dl,
    );
    form.appendChild(opts);
    const acts = el('div', 'acts');
    acts.append(c.count, el('span', 'sp'), cmdButton(commands, t('playlists:ask.cancel'), 'playlists.builder', { act: 'cancel' }), cmdButton(commands, t('playlists:ask.ok'), 'playlists.builder', { act: 'save' }, 'on'));
    form.appendChild(acts);
    c.box.replaceChildren(form);
    count();
  }

  function count() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const c = cur;
      const api = P.api();
      if (!c || !api) return;
      const n = await api.preview(c.rules).catch(() => null);
      if (cur === c) c.count.textContent = n == null ? '' : t('playlists:builder.count', { count: n });
    }, 120);
  }

  /** @param {boolean} ok */
  function close(ok) {
    if (!cur) return;
    const c = cur;
    cur = null;
    c.box.remove();
    c.done(ok ? { name: c.name.trim() || t('playlists:new.smart'), rules: cleanRules(c.rules) } : null);
  }

  return {
    isOpen: () => !!cur,
    /** @param {{name: string, rules: SmartRules | null}} o @returns {Promise<{name: string, rules: SmartRules} | null>} */
    async open(o) {
      close(false);
      const lib = /** @type {any} */ (P.library());
      labels = lib.facets ? (await lib.facets('label').catch(() => [])).map((/** @type {any} */ f) => f.name) : [];
      const box = el('div', 'lb-dialog pl-builder');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', t('playlists:builder.title'));
      const rules = o.rules ? cleanRules(o.rules) : { ...emptyRules(), rules: [{ field: 'rating', op: 'gte', value: 4 }] };
      P.ui()?.root.appendChild(box);
      return new Promise((done) => {
        cur = { box, name: o.name, rules, done, count: el('span', 'pl-count') };
        draw();
        setTimeout(() => /** @type {HTMLInputElement | null} */ (box.querySelector('input'))?.select(), 0);
      });
    },
    /** @param {{act: string, i?: number, value?: any}} a */
    apply(a) {
      if (!cur) return;
      const r = cur.rules;
      const rule = /** @type {Rule | undefined} */ (a.i != null ? r.rules[a.i] : undefined);
      switch (a.act) {
        case 'save': return close(true);
        case 'cancel': return close(false);
        case 'name': cur.name = String(a.value); return;
        case 'match': r.match = a.value === 'any' ? 'any' : 'all'; break;
        case 'add': r.rules.push({ field: 'title', op: 'contains', value: '' }); return draw();
        case 'remove': r.rules.splice(Number(a.i), 1); return draw();
        case 'field': if (rule) Object.assign(rule, { field: a.value, op: OPS[FIELDS[a.value]?.type || 'text'][0], value: '' }, { value2: undefined }); return draw();
        case 'op': if (rule) rule.op = a.value; return draw();
        case 'value': if (rule) rule.value = a.value; break;
        case 'value2': if (rule) rule.value2 = a.value; break;
        case 'limit': r.limit = Number(a.value) > 0 ? Number(a.value) : null; break;
        case 'sort': r.sort = a.value; break;
        case 'desc': r.desc = !!a.value; break;
      }
      const bad = new Set(incomplete(r).map((p) => p.join('.')));
      cur.box.querySelectorAll('.pl-rule').forEach((row, i) => row.classList.toggle('bad', bad.has(String(i))));
      count();
    },
  };
}
