//! stack-out: the exclusive, bit-perfect output sidecar (docs/decisions/008). Reads framed
//! PCM on stdin, writes it untouched to a device held exclusively (ALSA hw: or any PCM name
//! on Linux, WASAPI exclusive on Windows). Frames: [kind u8][len u32 LE][payload]. Kinds:
//! F format, D data, E end of track, X stop now (drop queue, release device), Q quit after
//! drain. Events go to stdout as JSON lines so Electron main parses them without a library.
mod fmt;
mod ev;
mod paced;
#[cfg(target_os = "linux")]
mod out_alsa;
#[cfg(windows)]
mod out_wasapi;

use ev::{emit, esc};
use fmt::{Format, Sink};
use std::io::Read;
use std::sync::mpsc::{sync_channel, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

enum Msg {
    Format(Format),
    Data(Vec<u8>),
    End,
    Stop,
    Quit,
}

fn reader(tx: std::sync::mpsc::SyncSender<Msg>) {
    let mut inp = std::io::stdin().lock();
    loop {
        let mut head = [0u8; 5];
        if inp.read_exact(&mut head).is_err() {
            let _ = tx.send(Msg::Quit);
            return;
        }
        let len = u32::from_le_bytes([head[1], head[2], head[3], head[4]]) as usize;
        let mut body = vec![0u8; len];
        if inp.read_exact(&mut body).is_err() {
            let _ = tx.send(Msg::Quit);
            return;
        }
        let m = match head[0] {
            b'F' => match Format::parse(&body) {
                Some(f) => Msg::Format(f),
                None => {
                    emit(r#"{"ev":"error","code":"format","msg":"bad format frame"}"#.into());
                    continue;
                }
            },
            b'D' => Msg::Data(body),
            b'E' => Msg::End,
            b'X' => Msg::Stop,
            _ => Msg::Quit,
        };
        // A full channel blocks here: that is the back-pressure that keeps memory flat.
        if tx.send(m).is_err() {
            return;
        }
    }
}

/// Why an open failed, as the app needs it: busy (another program holds the device, fall
/// back and name it), format (the device lacks this rate or depth), or anything else.
fn code_of(e: &str) -> &'static str {
    let l = e.to_ascii_lowercase();
    if l.contains("busy") || l.contains("in use") || l.contains("in_use") {
        "busy"
    } else if l.starts_with("format") || l.starts_with("rate") || l.starts_with("channels")
        || l.contains("device rate") || l.contains("unsupported") || l.contains("would change")
    {
        "format"
    } else {
        "open"
    }
}

struct Out {
    sink: Option<Box<dyn Sink>>,
    cur: Option<Format>,
    /// Frames handed to the device since the last X, all tracks together.
    written: u64,
    /// The last position reported, so a quiet device is not reported again and again.
    told: i64,
    told_at: Instant,
}

impl Out {
    /// Frames heard since the last X: what was written minus what the device still holds.
    fn pos(&mut self, force: bool) {
        let delay = self.sink.as_mut().map(|s| s.delay_frames()).unwrap_or(0);
        let heard = (self.written as i64 - delay).max(0);
        if heard != self.told && (force || self.told_at.elapsed() >= Duration::from_millis(100)) {
            self.told = heard;
            self.told_at = Instant::now();
            emit(format!(r#"{{"ev":"pos","frames":{heard}}}"#));
        }
    }
}

fn run(dev: &str, rx: Receiver<Msg>, force32: bool, paced: bool) {
    let t0 = Instant::now();
    let mut o = Out { sink: None, cur: None, written: 0, told: -1, told_at: Instant::now() };
    let mut tracks = 0u32;
    let mut bytes = 0u64;
    let mut first = true;
    // Pipe chunks need not end on a frame boundary; the device only takes whole frames.
    let mut carry: Vec<u8> = Vec::new();
    loop {
        let m = match rx.recv_timeout(Duration::from_millis(100)) {
            Ok(m) => m,
            // Quiet: the device keeps playing what it holds; tell the app how far it got.
            Err(RecvTimeoutError::Timeout) => {
                o.pos(true);
                continue;
            }
            Err(RecvTimeoutError::Disconnected) => break,
        };
        match m {
            Msg::Format(f) => {
                // Same format: keep the device open so the next track joins with no gap.
                // Every F still gets one answer, so the app can pair answers with requests.
                if o.cur == Some(f) && o.sink.is_some() {
                    emit(r#"{"ev":"open","kept":true}"#.into());
                    continue;
                }
                if let Some(mut s) = o.sink.take() {
                    s.drain();
                }
                carry.clear();
                match open(dev, f, force32) {
                    Ok(s) => {
                        let s: Box<dyn Sink> = if paced {
                            Box::new(paced::Paced::new(s, f.rate, f.channels as usize * f.container as usize))
                        } else {
                            s
                        };
                        emit(format!(
                            r#"{{"ev":"open","dev":"{}","rate":{},"ch":{},"bits":{},"devContainer":{},"exclusive":true,"ms":{}}}"#,
                            esc(dev), f.rate, f.channels, f.bits, s.container(), t0.elapsed().as_millis()
                        ));
                        o.sink = Some(s);
                        o.cur = Some(f);
                    }
                    // Not fatal: PCM is dropped until the app sends X or another F.
                    Err(e) => {
                        o.cur = None;
                        emit(format!(r#"{{"ev":"error","code":"{}","msg":"{}"}}"#, code_of(&e), esc(&e)));
                    }
                }
            }
            Msg::Data(d) => {
                // After device-lost or a failed open, drop PCM until the app sends F.
                let (Some(s), Some(f)) = (o.sink.as_mut(), o.cur) else { continue };
                let fb = f.channels as usize * f.container as usize;
                carry.extend_from_slice(&d);
                let whole = carry.len() / fb * fb;
                let rest = carry.split_off(whole);
                let chunk = std::mem::replace(&mut carry, rest);
                if let Err(e) = s.write(&chunk) {
                    emit(format!(r#"{{"ev":"error","code":"device-lost","msg":"{}"}}"#, esc(&e)));
                    carry.clear();
                    o.sink = None;
                    o.cur = None;
                    continue;
                }
                o.written += (chunk.len() / fb) as u64;
                bytes += chunk.len() as u64;
                if first {
                    first = false;
                    emit(format!(r#"{{"ev":"started","ms":{}}}"#, t0.elapsed().as_millis()));
                }
                o.pos(false);
            }
            Msg::End => {
                // A partial frame left at a track's end must not shift the next track.
                carry.clear();
                tracks += 1;
                let delay = o.sink.as_mut().map(|s| s.delay_frames()).unwrap_or(0);
                emit(format!(r#"{{"ev":"track-end","n":{tracks},"written":{},"delayFrames":{delay}}}"#, o.written));
            }
            Msg::Stop => {
                if let Some(mut s) = o.sink.take() {
                    s.drop_now();
                }
                carry.clear();
                o.cur = None;
                o.written = 0;
                o.told = -1;
                emit(r#"{"ev":"released"}"#.into());
            }
            Msg::Quit => break,
        }
    }
    if let Some(mut s) = o.sink.take() {
        s.drain();
    }
    o.pos(true);
    emit(format!(r#"{{"ev":"drained","bytes":{bytes},"tracks":{tracks},"ms":{}}}"#, t0.elapsed().as_millis()));
}

#[cfg(target_os = "linux")]
fn open(dev: &str, f: Format, force32: bool) -> Result<Box<dyn Sink>, String> {
    Ok(Box::new(out_alsa::AlsaSink::open(dev, f, force32)?))
}
#[cfg(windows)]
fn open(dev: &str, f: Format, force32: bool) -> Result<Box<dyn Sink>, String> {
    Ok(Box::new(out_wasapi::WasapiSink::open(dev, f, force32)?))
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--version") {
        println!(r#"{{"ev":"version","v":"{}"}}"#, env!("CARGO_PKG_VERSION"));
        return;
    }
    if args.iter().any(|a| a == "--list") {
        #[cfg(target_os = "linux")]
        out_alsa::list();
        #[cfg(windows)]
        out_wasapi::list();
        return;
    }
    let dev = args.iter().position(|a| a == "--device").and_then(|i| args.get(i + 1)).cloned()
        .unwrap_or_else(|| "default".into());
    let force32 = args.iter().any(|a| a == "--container32");
    let paced = args.iter().any(|a| a == "--paced");
    // ~64 chunks of 64 KiB: a few seconds of 24/96 queued, enough to take the next track early.
    let (tx, rx) = sync_channel(64);
    std::thread::spawn(move || reader(tx));
    emit(format!(r#"{{"ev":"ready","v":"{}"}}"#, env!("CARGO_PKG_VERSION")));
    run(&dev, rx, force32, paced);
}

#[cfg(test)]
mod tests {
    use super::code_of;
    #[test]
    fn open_errors_are_sorted() {
        assert_eq!(code_of("open hw:0,0: ALSA function 'snd_pcm_open' failed with error 'EBUSY: Device or resource busy'"), "busy");
        assert_eq!(code_of("exclusive: AUDCLNT_E_DEVICE_IN_USE"), "busy");
        assert_eq!(code_of("device rate 48000 != file rate 44100"), "format");
        assert_eq!(code_of("format: EINVAL"), "format");
        assert_eq!(code_of("open hw:9,0: ENOENT"), "open");
    }
}
