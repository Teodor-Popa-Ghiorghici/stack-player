# fun · interface sounds, big-screen mode, record shop shelf, game discs (B26)

- **Interface sounds** (`fun.sounds`, off by default; `fun.soundVolume`): a synthesised blip per action kind
  (src/shared/fun/sounds.js) in a separate small audio context, so the music output never carries them.
- **Big-screen (car) mode** (`fun.big-screen`, Ctrl+Shift+B): huge previous / play / next, the song in large type;
  Escape leaves.
- **Record shop shelf** (`fun.shelf`, sidebar "Record shop"): albums as spines, a hovered one slides out, click opens it.
- **Game discs** (easter egg): type G A M E S anywhere outside a text field: five chiptunes generated from seeds
  (src/shared/fun/chiptune.js, no recordings) land on the rack's shelf and the first plays.
- Test hook: `__stack.fun()` → `{big, sounds, games}`.
