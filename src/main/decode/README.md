# Decode service (B09)

Main-process side of playback (decision 009). `electron/ipc/decode.js` answers
`stack:decode:open` with a MessagePort; the renderer's worklet reads PCM from it.

| File | What |
| --- | --- |
| `service.js` | a session per request; missing file -> `{type:'format', absent:true}`; bytes -> temp file; waveform peaks |
| `session.js` | one FFmpeg: WAV header, stderr info, credit-based flow (pauses FFmpeg's pipe), MP4 trim |
| `args.js` | command lines; which binary (STACK_FFMPEG, packaged, `vendor/ffmpeg/<platform>-<arch>`, PATH) |
| `mp4.js` | exact MP4/M4A length (mdhd minus edit-list delay, or iTunSMPB) |
| `wavhead.js`, `info.js` | pure parsers |

Port protocol. Main -> renderer: `format {rate, channels, info, spawnMs}` (or `absent`),
`pcm {data: Float32Array interleaved}`, `end {frames}`, `error {message}`. Renderer -> main:
`credit {frames}`, `close`. Nothing but the format is sent before the first credit (a
request may carry one: `credit`).

Build the binary: `node vendor/ffmpeg/fetch.mjs [--target win32-x64]` (Linux; mingw-w64 for Windows).
