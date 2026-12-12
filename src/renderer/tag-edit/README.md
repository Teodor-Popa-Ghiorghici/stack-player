# tag-edit · batch tag editor (B26)

"Edit tags in files" (`tags.edit-files`, right-click menu in the library, palette): the picked tracks' fields
in the library's form (mixed values blank; Track # takes `#` or `#/#` to number them in order), then a preview
of every file's changes, then **Write** puts real tags into the files. FLAC (Vorbis comments) and MP3 (ID3v2.3
and v2.4; a tagless MP3 gets v2.4) are written; other formats are listed and skipped. Every other field and
frame (pictures, lyrics, ReplayGain) is kept; the audio bytes are never touched.

Undo (the library's Undo button / Ctrl+Z) restores each file's old tag bytes exactly, unless something else
changed the file since. Journals: `<userData>/library/tag-undo/` (last 20 batches).

Code: pure planning and tag building in src/shared/tag-edit/, file writes in src/main/library/tag-write/.
Test hook: `__stack.tagEditor()` → `{preview, last}`.
