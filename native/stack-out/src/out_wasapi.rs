//! Windows: WASAPI exclusive, event driven. cpal is not used because its WASAPI backend
//! only opens shared streams (always through the Windows mixer). Compile-checked in the
//! spike; it has not run on a real device yet (V3 on Teo's PC does that in B20).
use crate::ev::{emit, esc};
use crate::fmt::{s24_3_to_s32, Format, Sink};
use wasapi::*;

pub struct WasapiSink {
    client: AudioClient,
    render: AudioRenderClient,
    event: Handle,
    block: usize,
    repack: bool,
    container: u16,
    started: bool,
    pending: Vec<u8>,
}

fn find(dev: &str) -> Result<Device, String> {
    let en = DeviceEnumerator::new().map_err(|e| e.to_string())?;
    if dev == "default" {
        return en.get_default_device(Direction::Render).map_err(|e| e.to_string());
    }
    en.get_device(dev).map_err(|e| e.to_string())
}

impl WasapiSink {
    pub fn open(dev: &str, f: Format, force32: bool) -> Result<WasapiSink, String> {
        let _ = initialize_mta();
        let device = find(dev)?;
        let mut client = device.get_iaudioclient().map_err(|e| e.to_string())?;
        let st = if f.float { SampleType::Float } else { SampleType::Int };
        let store = if force32 && f.container == 3 { 32 } else { f.container as usize * 8 };
        let want = WaveFormat::new(store, f.bits as usize, st, f.rate as usize, f.channels as usize, None);
        // The quirks helper retries the usual driver demands (24-in-32, plain WAVEFORMATEX);
        // anything it returns keeps the same rate and valid bits, so the data is unchanged.
        let got = client.is_supported_exclusive_with_quirks(&want).map_err(|e| format!("format: {e}"))?;
        if got.get_samplespersec() != f.rate as u32 || got.get_validbitspersample() != f.bits {
            return Err("device would change rate or depth".into());
        }
        let container = got.get_bitspersample() / 8;
        let (_, min) = client.get_device_period().map_err(|e| e.to_string())?;
        let period = client
            .calculate_aligned_period_near(2 * min, Some(128), &got)
            .map_err(|e| e.to_string())?;
        client
            .initialize_client(&got, Direction::Render, StreamMode::EventsExclusive { period_hns: period }, None)
            .map_err(|e| format!("exclusive: {e}"))?;
        let event = client.set_get_eventhandle().map_err(|e| e.to_string())?;
        let render = client.get_audiorenderclient().map_err(|e| e.to_string())?;
        Ok(WasapiSink {
            block: got.get_blockalign() as usize,
            client,
            render,
            event,
            repack: f.container == 3 && container == 4,
            container,
            started: false,
            pending: Vec::new(),
        })
    }

    /// Exclusive event mode wants whole device buffers: write one each time the event fires.
    fn pump(&mut self, flush: bool) -> Result<(), String> {
        loop {
            let room = self.client.get_available_space_in_frames().map_err(|e| e.to_string())? as usize;
            let need = room * self.block;
            if room == 0 || (self.pending.len() < need && !flush) || self.pending.is_empty() {
                return Ok(());
            }
            let mut chunk: Vec<u8> = self.pending.drain(..need.min(self.pending.len())).collect();
            chunk.resize(need, 0); // only the very last buffer of a stream is padded
            self.render.write_to_device(&chunk, None).map_err(|e| e.to_string())?;
            if !self.started {
                self.client.start_stream().map_err(|e| e.to_string())?;
                self.started = true;
            }
            // A device that stops answering (unplugged, asleep) surfaces here as an error.
            self.event.wait_for_event(1000).map_err(|_| "device stopped".to_string())?;
        }
    }
}

impl Sink for WasapiSink {
    fn write(&mut self, pcm: &[u8]) -> Result<(), String> {
        if self.repack {
            self.pending.extend(s24_3_to_s32(pcm));
        } else {
            self.pending.extend_from_slice(pcm);
        }
        self.pump(false)
    }
    fn delay_frames(&mut self) -> i64 {
        let queued = self.client.get_current_padding().unwrap_or(0) as i64;
        queued + (self.pending.len() / self.block) as i64
    }
    fn drain(&mut self) {
        let _ = self.pump(true);
        // The event after the last write means that buffer is playing; wait until it is done.
        if self.started {
            let _ = self.event.wait_for_event(1000);
        }
        let _ = self.client.stop_stream();
    }
    fn drop_now(&mut self) {
        self.pending.clear();
        let _ = self.client.stop_stream();
        let _ = self.client.reset_stream();
    }
    fn container(&self) -> u16 {
        self.container
    }
}

pub fn list() {
    let Ok(en) = DeviceEnumerator::new() else { return };
    let Ok(col) = en.get_device_collection(Direction::Render) else { return };
    for d in &col {
        if let Ok(d) = d {
            emit(format!(r#"{{"ev":"device","id":"{}","desc":"{}","kind":"exclusive"}}"#,
                esc(&d.get_id().unwrap_or_default()), esc(&d.get_friendlyname().unwrap_or_default())));
        }
    }
}
