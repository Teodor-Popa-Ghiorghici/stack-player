# src/renderer/help · the offline help page (B24)

- `index.js` (`mountHelp`, F1 or `help.open`): the topics, then every keyboard shortcut. The topics are text from
  `locales/<lang>/help.json` (`topic.<id>.title`, `topic.<id>.p1..pN`); which topics exist and how many paragraphs
  each has is `src/shared/help/topics.js`, and its test fails when a language misses a key.
- The shortcut tables are built from the live command registry (`shortcutGroups`), so a user's own bindings show and
  a new command with a key appears without anyone editing the help.
- To add a topic: one entry in `TOPICS`, its keys in every `help.json`. The page chrome is `../about/overlay.js`.
