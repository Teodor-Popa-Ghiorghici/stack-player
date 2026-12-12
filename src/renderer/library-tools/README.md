# library-tools · duplicates, covers, liner notes, on this day (B26)

- **Duplicate finder**: place `dupes` (sidebar Tools > Duplicates, command `tools.dupes`). Copies of one
  song (folded artist + title, lengths within 2 s; src/shared/library-tools/dupes.js), the copy to keep
  first (lossless, bits, rate, bitrate, oldest). `tools.label-dupes` labels the other copies "duplicate"
  (B10 labels, undoable); nothing is deleted.
- **Cover art manager**: place `nocover` (`tools.covers`): albums without a cover; "Find images" lists the
  images in the album's folders (and Scans/, Artwork/, Covers/ under them); one click makes it the cover.
  The choice is kept in `album_extras` (library.db migration 5) and survives rescans.
- **Liner notes**: `tools.liner-notes` (album menu, palette): a booklet with pages (blank lines split them),
  Edit / Save. Stored in `album_extras.notes`.
- **On this day**: place `onthisday` (`tools.on-this-day`): albums first played a year ago today.
- Service: src/main/library/tools/ (`tool*` methods). Fixture library (`library.source` 'fake'): the tools say
  they need the real library.
- Test hook: `__stack.libraryTools()` → `{booklet, choices}`.
