# src/contracts/

The shared shapes every area codes against. Each file is a JSDoc type plus a small
working implementation or fake, so an area can be built before the real thing exists.

| File | Gives | Real version |
| --- | --- | --- |
| events.js | `createBus()`: on/off/once/emit/count | final |
| commands.js | `createCommands()`: register/run/has/get/list, `ran`/`failed` events | core final; keys and palette B11 |
| i18n.js | `createI18n({load})`: t (ICU messages), fallback, pseudo-locales, label overlay, `dir()` | B14 (src/shared/i18n/) |
| settings.js | `createSettings({schemas, backend})`: get/set/reset/subscribe/flush; `memoryBackend()` | final |
| library.js | `Library` type, `createFakeLibrary(data)` (data from tools/fixtures/library-fake.mjs) | B05, B10 |
| engine.js | `Engine` type, `createNullEngine()`: correct clock and queue, no audio | B02 legacy, B09 real |
| lyrics.js | `LyricDoc`/`LyricLine` types, `emptyDoc()`, `checkDoc()` | B06 |
| testhook.js | `createTestHook()` → `window.__stack` when STACK_TEST=1 | tap: B04 |

Optional fields may be added in any PR. Breaking changes go in their own PR, merged first.
- testhook.js `commandIds()` (optional, B03): registered command ids, used by the observe tour and perf probes.
