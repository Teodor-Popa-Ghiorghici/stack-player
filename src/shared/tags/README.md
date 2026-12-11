# src/shared/tags/ (B05)

Pure tag and stream-info readers. `readTags(source, {pictures})` → `{tags, tech}` or `null`.
A source is `{size, read(offset, length)}`; wrap a file with `cachedSource` so only the blocks
a parser asks for are read (head, tail, MP4 `moov`).

| Format | Info from | Tags |
| --- | --- | --- |
| MP3/MP2 | first frame, Xing/Info + LAME (gapless), VBRI, CBR estimate | ID3v2.2–2.4, APEv2, ID3v1 |
| FLAC | STREAMINFO | Vorbis comments, PICTURE |
| Ogg Vorbis / Opus / FLAC | id header, granule of the last page | Vorbis comments |
| MP4/M4A (AAC, ALAC) | mvhd/mdhd, stsd, esds, alac | ilst, iTunes freeform (`----`) |
| WAV/RF64 | fmt, data (ds64) | LIST INFO, id3 chunk |
| AIFF/AIFC | COMM (80-bit rate) | ID3 chunk, NAME/AUTH/ANNO |
| WavPack, Monkey's | block / MAC header | APEv2, ID3v1 |

Every reader maps its keys to Vorbis-style names and calls `setField` (model.js), so field
meaning lives in one place. `testkit.js` / `testkit-more.js` build small valid files for tests.
