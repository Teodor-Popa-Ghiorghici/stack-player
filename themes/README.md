# themes/

Starter themes (B18), served read-only at `stack://app/themes/`. Each is a folder laid out
like a `.stacktheme` (`<id>/theme.json`, pictures under `<id>/images/`), listed in
`index.json` in the order the app shows them. Their names come from
`locales/<lang>/theme.json` (`starter.<id>`), so they are translated.

Holytron Rack is empty on purpose: the token defaults in `src/shared/theme/tokens.js` are
its values. Every theme.json here is in canonical form (`serializeTheme`) and passes the
contrast check (`src/shared/theme/starters.test.js`). The format is in
`src/renderer/theme/README.md`.
