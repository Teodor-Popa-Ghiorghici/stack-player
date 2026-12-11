import { test } from 'node:test';
import assert from 'node:assert/strict';
import { place, TAB_STRIP } from './place.js';
import { preset, PRESET_IDS } from './presets.js';
import { BAR_SIZE } from './doc.js';

const R = { x: 0, y: 0, w: 1280, h: 720 };

test('Hi-Fi Rack: the rack takes the whole window', () => {
  assert.deepEqual(place(/** @type {any} */ (preset('hifi-rack')), R), [{ kind: 'panel', panel: 'rack', rect: R, path: [] }]);
});

test('toolbars take their size, panels share the rest by weight, nothing overlaps', () => {
  for (const id of PRESET_IDS)
    for (const rect of [R, { x: 0, y: 0, w: 1920, h: 1080 }, { x: 0, y: 0, w: 853, h: 480 }]) {
      const out = place(/** @type {any} */ (preset(id)), rect);
      const boxes = out.filter((p) => p.kind === 'panel' || p.kind === 'toolbar' || p.kind === 'tabs');
      const area = boxes.reduce((a, p) => a + p.rect.w * p.rect.h, 0);
      assert.equal(area, rect.w * rect.h, `${id} ${rect.w}: the boxes tile the window`);
      for (const p of out) if (p.kind === 'toolbar') assert.equal(p.dir === 'row' ? p.rect.h : p.rect.w, BAR_SIZE);
    }
  const m = place(/** @type {any} */ (preset('minimal')), R);
  const top = m.find((p) => p.kind === 'panel' && p.panel === 'art');
  const wave = m.find((p) => p.kind === 'panel' && p.panel === 'waveform');
  assert.equal(top?.rect.h, Math.round(((720 - BAR_SIZE) * 3) / 4));
  assert.equal(wave?.rect.y, (top?.rect.h || 0) + BAR_SIZE);
});

test('tabs: a strip and the shown tab; gutters between growing neighbours', () => {
  const out = place(/** @type {any} */ (preset('big-screen')), R);
  const t = /** @type {any} */ (out.find((p) => p.kind === 'tabs'));
  assert.deepEqual(t.tabs, ['lyrics', 'queue', 'library', 'eq']);
  assert.equal(t.rect.h, TAB_STRIP);
  const lyr = /** @type {any} */ (out.find((p) => p.kind === 'panel' && p.panel === 'lyrics'));
  assert.equal(lyr.rect.y, t.rect.y + TAB_STRIP);
  assert.deepEqual(lyr.path, [0, 1, 0]);
  assert.ok(!out.some((p) => p.kind === 'panel' && p.panel === 'queue'), 'hidden tabs are not placed');
  const g = out.filter((p) => p.kind === 'gutter');
  assert.ok(g.some((p) => p.kind === 'gutter' && p.dir === 'row' && p.path.length === 1));
  assert.ok(!g.some((p) => p.kind === 'gutter' && p.path.length === 0), 'no gutter beside a toolbar');
});

test('a measured toolbar size wins', () => {
  const out = place(/** @type {any} */ (preset('pocket')), { x: 0, y: 0, w: 400, h: 700 }, { bars: { main: 50 } });
  assert.equal(/** @type {any} */ (out.find((p) => p.kind === 'toolbar')).rect.h, 50);
});
