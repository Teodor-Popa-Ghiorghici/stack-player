import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateArea } from './migrate.js';

const schema = {
  area: 'x',
  version: 3,
  defaults: { volume: 0.8, lang: 'en', tags: [] },
  migrations: {
    2: (o) => ({ ...o, volume: o.vol / 100 }),
    3: (o) => ({ ...o, lang: o.language }),
  },
};

test('fills defaults for empty storage', () => {
  assert.deepEqual(migrateArea(schema, undefined).values, { volume: 0.8, lang: 'en', tags: [] });
});

test('runs migrations in order', () => {
  const r = migrateArea(schema, { _v: 1, vol: 50, language: 'ro' });
  assert.deepEqual(r.values, { volume: 0.5, lang: 'ro', tags: [] });
  assert.equal(r.migrated, true);
});

test('drops unknown keys and wrong types', () => {
  const r = migrateArea(schema, { _v: 3, volume: 'loud', junk: 1, tags: ['a'] });
  assert.deepEqual(r.values, { volume: 0.8, lang: 'en', tags: ['a'] });
});

test('values from a newer app version are kept when they type-check', () => {
  assert.equal(migrateArea(schema, { _v: 9, volume: 0.3 }).values.volume, 0.3);
});
