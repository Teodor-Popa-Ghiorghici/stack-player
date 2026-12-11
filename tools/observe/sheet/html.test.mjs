import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sheetHtml } from './html.mjs';

test('sheet escapes captions, flags diffs and stays offline', () => {
  const h = sheetHtml({
    title: 'tour <linux>',
    items: [
      { src: 'file:///a/home.png', caption: 'home' },
      { src: 'file:///a/x.png', caption: '<x>', flag: 'changed' },
    ],
  });
  assert.match(h, /tour &lt;linux&gt;/);
  assert.match(h, /&lt;x&gt; <b>changed<\/b>/);
  assert.match(h, /class="flag"/);
  assert.match(h, /default-src 'none'; img-src file:/);
  assert.doesNotMatch(h, /https?:/);
  assert.match(sheetHtml({ title: 't', items: [] }), /no screenshots/);
});
