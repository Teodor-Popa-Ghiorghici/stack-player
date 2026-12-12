//! Linux: open the named PCM (hw:CARD,DEV for bit-perfect) with no plug layer, at the
//! file's exact rate and format. If the device cannot take the format, fail; the app then
//! falls back to shared output with a reason instead of resampling silently.
use crate::ev::{emit, esc};
use crate::fmt::{s24_3_to_s32, Format, Sink};
use alsa::pcm::{Access, Format as AF, HwParams, PCM};
use alsa::{Direction, ValueOr};

pub struct AlsaSink {
    pcm: PCM,
    repack: bool,
    container: u16,
}

fn alsa_format(f: &Format, container: u16) -> Result<AF, String> {
    Ok(match (f.float, container) {
        (true, 4) => AF::FloatLE,
        (false, 2) => AF::S16LE,
        (false, 3) => AF::S243LE,
        // 24 valid bits in a 32-bit slot is S32_LE to ALSA hw (MSB-aligned).
        (false, 4) => AF::S32LE,
        _ => return Err(format!("unsupported container {container}")),
    })
}

fn try_open(dev: &str, f: &Format, container: u16) -> Result<PCM, String> {
    let pcm = PCM::new(dev, Direction::Playback, false).map_err(|e| format!("open {dev}: {e}"))?;
    {
        let hw = HwParams::any(&pcm).map_err(|e| e.to_string())?;
        // No resampling in alsa-lib: a rate the device lacks is an error, never a silent SRC.
        hw.set_rate_resample(false).map_err(|e| e.to_string())?;
        hw.set_access(Access::RWInterleaved).map_err(|e| e.to_string())?;
        hw.set_format(alsa_format(f, container)?).map_err(|e| format!("format: {e}"))?;
        hw.set_channels(f.channels as u32).map_err(|e| format!("channels: {e}"))?;
        hw.set_rate(f.rate, ValueOr::Nearest).map_err(|e| format!("rate: {e}"))?;
        hw.set_buffer_time_near(200_000, ValueOr::Nearest).map_err(|e| e.to_string())?;
        hw.set_period_time_near(20_000, ValueOr::Nearest).map_err(|e| e.to_string())?;
        pcm.hw_params(&hw).map_err(|e| format!("hw_params: {e}"))?;
    }
    let got = pcm.hw_params_current().and_then(|h| h.get_rate()).map_err(|e| e.to_string())?;
    if got != f.rate {
        return Err(format!("device rate {got} != file rate {}", f.rate));
    }
    Ok(pcm)
}

impl AlsaSink {
    pub fn open(dev: &str, f: Format, force32: bool) -> Result<AlsaSink, String> {
        if f.container == 3 && !force32 {
            if let Ok(pcm) = try_open(dev, &f, 3) {
                return Ok(AlsaSink { pcm, repack: false, container: 3 });
            }
        }
        if f.container == 3 {
            let pcm = try_open(dev, &f, 4)?;
            return Ok(AlsaSink { pcm, repack: true, container: 4 });
        }
        let pcm = try_open(dev, &f, f.container)?;
        Ok(AlsaSink { pcm, repack: false, container: f.container })
    }
}

impl Sink for AlsaSink {
    fn write(&mut self, pcm: &[u8]) -> Result<(), String> {
        let owned;
        let mut buf: &[u8] = if self.repack {
            owned = s24_3_to_s32(pcm);
            &owned
        } else {
            pcm
        };
        let frame = self.pcm.frames_to_bytes(1) as usize;
        let io = self.pcm.io_bytes();
        while !buf.is_empty() {
            match io.writei(buf) {
                Ok(0) => return Err("device accepted no frames".into()),
                Ok(n) => buf = &buf[n * frame..],
                // Underrun or resume after suspend (sleep/wake): recover and keep going.
                Err(e) => self.pcm.try_recover(e, true).map_err(|e| e.to_string())?,
            }
        }
        Ok(())
    }
    fn delay_frames(&mut self) -> i64 {
        self.pcm.delay().map(|d| d as i64).unwrap_or(0)
    }
    fn drain(&mut self) {
        let _ = self.pcm.drain();
    }
    fn drop_now(&mut self) {
        let _ = self.pcm.drop();
    }
    fn container(&self) -> u16 {
        self.container
    }
}

/// PCM names from ALSA's hints. Only `hw:` names reach the card with no plug layer, so the
/// app offers those for bit-perfect; the rest (default, sysdefault, pipewire...) are listed
/// as shared so the choice is visible but honest.
pub fn list() {
    if let Ok(hints) = alsa::device_name::HintIter::new_str(None, "pcm") {
        for h in hints {
            if let Some(n) = h.name {
                if h.direction == Some(Direction::Capture) {
                    continue;
                }
                let kind = if n.starts_with("hw:") { "exclusive" } else { "shared" };
                emit(format!(r#"{{"ev":"device","id":"{}","desc":"{}","kind":"{kind}"}}"#,
                    esc(&n), esc(&h.desc.unwrap_or_default())));
            }
        }
    }
}
