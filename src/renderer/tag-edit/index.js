/* B26: the batch tag editor. "Edit tags in files" on the picked tracks: the library's form,
   then a preview file by file, then real tags written into FLAC and MP3 files (other formats
   are listed and skipped). One Undo puts every file's old tag back. */
import { createPreview } from './preview.js';
import { MENU_EXTRA } from '../library/places.js';
import { FIELDS } from '../../shared/tag-edit/plan.js';

const NUM = new Set(['year', 'trackNo', 'discNo']);

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings, i18n: import('../../contracts/i18n.js').I18n,
 *   bridge: any, ready: Promise<unknown>, ui: () => any}} o
 */
export function mountTagEditor(o) {
  const { commands, i18n } = o;
  const t = i18n.t;
  const preview = createPreview({ t, commands });
  const call = (/** @type {string} */ m, /** @type {any[]} */ ...a) => o.bridge.library.call(m, ...a);
  const usable = () => o.settings.get('library.source') === 'db' && !!o.bridge.library;
  /** @type {{ids: string[], change: Record<string, string>} | null} */
  let pending = null;
  const reg = (/** @type {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} */ s) =>
    commands.register({ labelKey: `tags:cmd.${s.id.split('.')[1]}`, ...s });

  reg({
    id: 'tags.edit-files',
    icon: 'tag',
    /* args: {ids, change} skips the form (tests, sequences) */
    async run(/** @type {any} */ a) {
      const L = o.ui();
      if (!usable() || !L) return void L?.say('tags:note.noDb');
      let ids = a?.ids;
      let change = a?.change;
      if (!ids) {
        const tracks = await L.pickedTracks();
        if (!tracks.length) return void L.say('library:note.nothing');
        ids = tracks.map((/** @type {any} */ x) => x.id);
        const plan = await call('tagPlan', ids, {});
        const fields = FIELDS.filter((k) => k !== 'title' || ids.length === 1).map((k) => {
          const vals = new Set(plan.map((/** @type {any} */ r) => r.values?.[k] ?? ''));
          return { key: k, label: t(`library:field.${k}`), value: vals.size === 1 ? String([...vals][0]) : '', mixed: vals.size > 1, type: NUM.has(k) && k !== 'trackNo' ? 'number' : 'text' };
        });
        change = await L.dialogs.open({ title: t('tags:form.title', { count: ids.length }), fields, ok: t('tags:form.preview') });
        if (!change || !Object.keys(change).length) return;
      }
      pending = { ids, change };
      preview.open(await call('tagPlan', ids, change));
    },
  });
  reg({ id: 'tags.preview-close', hidden: true, when: () => preview.isOpen(), run: () => ((pending = null), preview.close()) });
  reg({
    id: 'tags.preview-write',
    hidden: true,
    when: () => preview.isOpen(),
    async run() {
      if (!pending) return;
      const p = pending;
      pending = null;
      preview.close();
      const L = o.ui();
      const r = await call('tagWrite', p.ids, p.change);
      if (r.batch) L?.undo.push({ key: 'tags:note.written', params: { count: r.written }, undo: () => call('tagUndo', r.batch) });
      L?.say(r.failed.length ? 'tags:note.writtenSome' : 'tags:note.written', { count: r.written, failed: r.failed.length }, !!r.batch);
      if (r.failed.length) console.warn('tags: writes failed', JSON.stringify(r.failed.slice(0, 5)));
      last = r;
    },
  });
  /** @type {any} */
  let last = null;
  MENU_EXTRA.push(() => (usable() ? [{ label: t('tags:cmd.edit-files'), id: 'tags.edit-files' }] : []));
  const ok = o.ready.then(() => i18n.load(['tags']));
  return { ready: ok, hook: () => ({ preview: preview.isOpen(), last }) };
}
