//! `--paced`: plays a device that has no clock of its own (the ALSA `null`/`file` tap in
//! tests) at real time, so positions, gapless queueing and track ends behave as they do on
//! a sound card. Never used with real hardware, whose writes already block.
use crate::fmt::Sink;
use std::time::{Duration, Instant};

pub struct Paced {
    inner: Box<dyn Sink>,
    rate: f64,
    frame: usize,
    start: Option<Instant>,
    written: u64,
    /// What a real card buffers ahead (the ALSA sink asks for 200 ms).
    ahead: f64,
}

impl Paced {
    pub fn new(inner: Box<dyn Sink>, rate: u32, frame: usize) -> Paced {
        Paced { inner, rate: rate as f64, frame, start: None, written: 0, ahead: 0.2 }
    }
    fn heard(&self) -> u64 {
        let t = self.start.map(|s| s.elapsed().as_secs_f64()).unwrap_or(0.0);
        ((t * self.rate) as u64).min(self.written)
    }
}

impl Sink for Paced {
    fn write(&mut self, pcm: &[u8]) -> Result<(), String> {
        self.inner.write(pcm)?;
        let start = *self.start.get_or_insert_with(Instant::now);
        self.written += (pcm.len() / self.frame) as u64;
        let due = self.written as f64 / self.rate - self.ahead;
        let now = start.elapsed().as_secs_f64();
        if due > now {
            std::thread::sleep(Duration::from_secs_f64(due - now));
        }
        Ok(())
    }
    fn delay_frames(&mut self) -> i64 {
        (self.written - self.heard()) as i64
    }
    fn drain(&mut self) {
        let left = self.delay_frames() as f64 / self.rate;
        std::thread::sleep(Duration::from_secs_f64(left));
        self.inner.drain();
    }
    fn drop_now(&mut self) {
        self.inner.drop_now();
    }
    fn container(&self) -> u16 {
        self.inner.container()
    }
}
