//! stack-out: B08 spike sidecar. Reads framed PCM on stdin, writes it untouched to an
//! exclusive device (ALSA hw:/any PCM name on Linux, WASAPI exclusive on Windows).
//! Frames: [kind u8][len u32 LE][payload]. Kinds: F format, D data, E end of track,
//! X stop now (drop queue, release device), Q quit after drain.
//! Events go to stdout as JSON lines so Electron main can parse them without a library.
mod fmt;
#[cfg(target_os = "linux")]
mod out_alsa;
#[cfg(windows)]
mod out_wasapi;

use fmt::{Format, Sink};
use std::io::{Read, Write};
use std::sync::mpsc::{sync_channel, Receiver};
use std::time::Instant;

enum Msg {
    Format(Format),
    Data(Vec<u8>),
    End,
    Stop,
    Quit,
}

fn ev(s: String) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{s}");
    let _ = out.flush();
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
                    ev(r#"{"ev":"error","code":"bad-format"}"#.into());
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

fn run(dev: &str, rx: Receiver<Msg>, force32: bool) -> Result<(), String> {
    let t0 = Instant::now();
    let mut sink: Option<Box<dyn Sink>> = None;
    let mut cur: Option<Format> = None;
    let mut tracks = 0u32;
    let mut bytes = 0u64;
    let mut first = true;
    // Pipe chunks need not end on a frame boundary; the device only takes whole frames.
    let mut carry: Vec<u8> = Vec::new();
    for m in rx {
        match m {
            Msg::Format(f) => {
                // Same format: keep the device open so the next track joins with no gap.
                if cur == Some(f) && sink.is_some() {
                    continue;
                }
                if let Some(mut s) = sink.take() {
                    s.drain();
                }
                let s = open(dev, f, force32)?;
                ev(format!(
                    r#"{{"ev":"open","dev":"{}","rate":{},"ch":{},"bits":{},"devContainer":{},"exclusive":true,"ms":{}}}"#,
                    dev, f.rate, f.channels, f.bits, s.container(), t0.elapsed().as_millis()
                ));
                sink = Some(s);
                cur = Some(f);
            }
            Msg::Data(d) => {
                // After device-lost (or X) drop PCM until the app sends F; do not exit.
                let (Some(s), Some(f)) = (sink.as_mut(), cur) else { continue };
                let fb = f.channels as usize * f.container as usize;
                carry.extend_from_slice(&d);
                let whole = carry.len() / fb * fb;
                let rest = carry.split_off(whole);
                let chunk = std::mem::replace(&mut carry, rest);
                if let Err(e) = s.write(&chunk) {
                    let e = e.replace('\\', "/").replace('"', "'");
                    ev(format!(r#"{{"ev":"error","code":"device-lost","msg":"{e}"}}"#));
                    carry.clear();
                    sink = None;
                    cur = None;
                    continue;
                }
                bytes += d.len() as u64;
                if first {
                    first = false;
                    ev(format!(r#"{{"ev":"started","ms":{}}}"#, t0.elapsed().as_millis()));
                }
            }
            Msg::End => {
                // A partial frame left at a track's end must not shift the next track.
                carry.clear();
                tracks += 1;
                let delay = sink.as_mut().map(|s| s.delay_frames()).unwrap_or(0);
                ev(format!(r#"{{"ev":"track-end","n":{tracks},"delayFrames":{delay}}}"#));
            }
            Msg::Stop => {
                if let Some(mut s) = sink.take() {
                    s.drop_now();
                }
                carry.clear();
                cur = None;
                ev(r#"{"ev":"released"}"#.into());
            }
            Msg::Quit => break,
        }
    }
    if let Some(mut s) = sink.take() {
        s.drain();
    }
    ev(format!(r#"{{"ev":"drained","bytes":{bytes},"tracks":{tracks},"ms":{}}}"#, t0.elapsed().as_millis()));
    Ok(())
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
    // ~64 chunks of 64 KiB: a few seconds of 24/96 queued, enough to take the next track early.
    let (tx, rx) = sync_channel(64);
    std::thread::spawn(move || reader(tx));
    if let Err(e) = run(&dev, rx, force32) {
        ev(format!(r#"{{"ev":"error","code":"fatal","msg":"{e}"}}"#));
        std::process::exit(1);
    }
}
