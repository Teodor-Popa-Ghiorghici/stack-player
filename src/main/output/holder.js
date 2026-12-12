/* Who holds an ALSA card we could not open (EBUSY): the kernel lists the owner of each
   open PCM in /proc/asound. Usually PipeWire or PulseAudio, which let go when idle. */

/**
 * @param {string} dev  an ALSA name such as hw:0,0, hw:CARD=Audio,DEV=1 or plughw:1
 * @param {{read: (p: string) => string | null}} fs
 * @returns {string | null}  the program's name, or null when it cannot be told
 */
export function holderOf(dev, fs) {
  const m = /^(?:plug)?hw:(?:CARD=)?([^,]+)(?:,(?:DEV=)?(\d+))?/.exec(dev);
  if (!m) return null;
  const card = /^\d+$/.test(m[1]) ? `card${m[1]}` : m[1];
  const status = fs.read(`/proc/asound/${card}/pcm${m[2] || 0}p/sub0/status`);
  const pid = status && /owner_pid\s*:\s*(\d+)/.exec(status)?.[1];
  if (!pid) return null;
  return fs.read(`/proc/${pid}/comm`)?.trim() || `pid ${pid}`;
}
