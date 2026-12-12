//! Wire format and the one lossless repack the spike allows (24-in-3 to 24-in-4).

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Format {
    pub rate: u32,
    pub channels: u16,
    /// Valid bits per sample: 16, 24 or 32.
    pub bits: u16,
    /// Bytes per sample on the wire: 2, 3 or 4.
    pub container: u16,
    pub float: bool,
}

impl Format {
    /// Payload: rate u32, channels u16, bits u16, container u16, float u8 (all LE).
    pub fn parse(b: &[u8]) -> Option<Format> {
        if b.len() < 11 {
            return None;
        }
        let f = Format {
            rate: u32::from_le_bytes([b[0], b[1], b[2], b[3]]),
            channels: u16::from_le_bytes([b[4], b[5]]),
            bits: u16::from_le_bytes([b[6], b[7]]),
            container: u16::from_le_bytes([b[8], b[9]]),
            float: b[10] != 0,
        };
        let ok = f.rate >= 8000 && f.channels >= 1 && matches!(f.container, 2 | 3 | 4)
            && f.bits <= f.container * 8;
        ok.then_some(f)
    }
}

/// Many DACs only take 24-bit audio in a 32-bit slot. Moving each 3-byte sample to the top
/// of 4 bytes (low byte zero) keeps every bit, so the stream is still bit-perfect.
pub fn s24_3_to_s32(src: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(src.len() / 3 * 4);
    for s in src.chunks_exact(3) {
        out.extend_from_slice(&[0, s[0], s[1], s[2]]);
    }
    out
}

pub trait Sink {
    fn write(&mut self, pcm: &[u8]) -> Result<(), String>;
    /// Frames written but not yet heard: tells the app when the track boundary is audible.
    fn delay_frames(&mut self) -> i64;
    fn drain(&mut self);
    /// Stop at once and release the device (the exclusive toggle's "off").
    fn drop_now(&mut self);
    fn container(&self) -> u16;
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn repack_keeps_bits() {
        let v = s24_3_to_s32(&[0x11, 0x22, 0x83, 0xff, 0xff, 0x7f]);
        assert_eq!(v, vec![0, 0x11, 0x22, 0x83, 0, 0xff, 0xff, 0x7f]);
        let i = i32::from_le_bytes([v[0], v[1], v[2], v[3]]) >> 8;
        assert_eq!(i, -0x7cddef); // 0x832211 sign-extended
    }
    #[test]
    fn parse_rejects_bad_container() {
        let mut b = vec![0x00, 0x77, 1, 0, 2, 0, 24, 0, 5, 0, 0];
        assert!(Format::parse(&b).is_none());
        b[8] = 3;
        assert_eq!(Format::parse(&b).unwrap().rate, 96000);
    }
}
