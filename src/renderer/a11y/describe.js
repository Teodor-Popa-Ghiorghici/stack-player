/* What each of the face's controls is to a screen reader (B22): its role, its name, its
   value and state, read from the face's own state; and what pressing or turning it runs.
   Names come from the commands' labels (the same words as the palette and Settings > Keys)
   or from the a11y namespace, never from the short words engraved on the canvas. */
import { BUTTONS } from '../face/commands_more.js';
import { EQ_BANDS } from '../engine/legacy/chain.js';
import { sliderKey } from '../../shared/a11y/controls.js';

/**
 * @typedef {{role: 'button' | 'slider', name: string, pressed?: boolean, current?: boolean,
 *   min?: number, max?: number, now?: number, text?: string}} Desc
 * @typedef {{id: string, args?: any}} Intent
 */

/**
 * @param {{X: any, commands: import('../../contracts/commands.js').Commands, t: (k: string, p?: any) => string}} o
 */
export function createDescriber({ X, commands, t }) {
  const S = X.F.S;
  /** The command a face button runs now (the layout may have pointed it elsewhere). @param {string} id @returns {Intent | null} */
  const pressOf = (id) => X.buttonPress?.(id) || (BUTTONS[id] ? { id: BUTTONS[id] } : null);
  /** @param {string} id */
  const cmdLabel = (id) => {
    const c = commands.get(id);
    return c?.labelKey ? t(c.labelKey) : id;
  };
  /** @param {number} i */
  const band = (i) => {
    const f = EQ_BANDS[i].f;
    return f >= 1000 ? t('a11y:bandK', { khz: f / 1000 }) : t('a11y:band', { hz: f });
  };
  /** @param {string} id @param {number} v */
  function knobText(id, v) {
    if (id.startsWith('eq') || id === 'pre') return t('a11y:value.db', { v });
    if (id === 'bal') return v === 0 ? t('a11y:value.centre') : t(v < 0 ? 'a11y:value.left' : 'a11y:value.right', { v: Math.abs(v) });
    if (id === 'speed') return t('a11y:value.speed', { v });
    return t('a11y:value.percent', { v });
  }
  /** @param {string} id */
  function knobSpan(id) {
    const k = X.knobs.KNOBS[id];
    const [min, max] = X.knobs.spanOf(k);
    return { value: k.get(), min, max, step: k.step };
  }

  /** @param {{k: string, id: any}} c @returns {Desc | null} */
  function describe(c) {
    if (c.k === 'knob') {
      const id = String(c.id);
      if (!X.knobs.KNOBS[id]) return null;
      const s = knobSpan(id);
      const name = id.startsWith('eq') ? t('a11y:knob.eq', { band: band(Number(id.slice(2))) }) : t(`a11y:knob.${id}`);
      return { role: 'slider', name, min: s.min, max: s.max, now: s.value, text: knobText(id, s.value) };
    }
    if (c.k === 'scrub') {
      const dur = S.dur || 0;
      return { role: 'slider', name: t('a11y:scrub'), min: 0, max: Math.round(dur), now: Math.round(S.pos || 0), text: t('a11y:value.position', { pos: S.pos || 0, dur }) };
    }
    if (c.k === 'row') {
      const d = S.list[c.id];
      if (!d) return null;
      const order = X.list.view();
      return { role: 'button', name: t('a11y:row.disc', { n: order.indexOf(c.id) + 1, title: d.name, artist: d.artist || '', hasArtist: d.artist ? 'yes' : 'no' }), current: c.id === S.ix };
    }
    if (c.k === 'dir') {
      const d = X.list.dirs().find((/** @type {any} */ x) => x.name === c.id);
      return { role: 'button', name: t('a11y:row.dir', { name: c.id, count: d ? d.count : 0 }) };
    }
    if (c.k === 'back') return { role: 'button', name: t('a11y:row.back') };
    if (c.k === 'btn') {
      if (c.id === 'search') return { role: 'button', name: t('a11y:search') };
      if (c.id === 'ab') return { role: 'button', name: cmdLabel('face.ab'), pressed: !!S.ab };
      const p = pressOf(c.id);
      if (!p) return null;
      const info = commands.get(p.id);
      return { role: 'button', name: cmdLabel(p.id), ...(info && info.toggled !== undefined ? { pressed: info.toggled } : {}) };
    }
    return null;
  }

  /** What Enter, Space or a screen reader's click on a button runs. @param {{k: string, id: any}} c @returns {Intent | null} */
  function press(c) {
    if (c.k === 'row') return { id: 'face.play-disc', args: { i: c.id, order: X.list.view() } };
    if (c.k === 'dir') return { id: 'face.open-folder', args: c.id };
    if (c.k === 'back') return { id: 'face.open-folder', args: null };
    if (c.k === 'btn' && c.id !== 'ab') return pressOf(c.id);
    return null;
  }

  /** What a key on a slider runs, or null when the key is not the slider's. @param {{k: string, id: any}} c @param {string} key @returns {Intent | null} */
  function slide(c, key) {
    if (c.k === 'knob') {
      const v = sliderKey(key, knobSpan(String(c.id)));
      return v == null ? null : { id: 'face.knob', args: { id: c.id, value: v } };
    }
    if (c.k === 'scrub') {
      if (!S.dur) return null;
      const v = sliderKey(key, { value: S.pos || 0, min: 0, max: S.dur, step: 5 });
      return v == null ? null : { id: 'player.seek', args: v };
    }
    return null;
  }

  return { describe, press, slide };
}
