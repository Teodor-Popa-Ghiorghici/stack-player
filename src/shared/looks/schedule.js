/* Theme schedule and rules (B26): which theme to wear now. In order: the birthday (on its
   date), a rule for the playing album, then the schedule: follow the system's light or dark
   mode, or switch by time of day. With none of them, the user's own choice stays. */

/** @typedef {{mode: 'off' | 'system' | 'time', light: string, dark: string, dayStart: string, nightStart: string,
 *   albums: Record<string, string>, birthday: string, birthdayTheme: string}} Looks */

/** 'HH:MM' to minutes; bad input is -1. @param {string} s */
export const minutes = (s) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ''));
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : -1;
};

/** Is it daytime at `now` (local)? A day that wraps midnight works too. @param {Date} now @param {string} dayStart @param {string} nightStart */
export function isDay(now, dayStart, nightStart) {
  const t = now.getHours() * 60 + now.getMinutes();
  const a = minutes(dayStart), b = minutes(nightStart); // prettier-ignore
  if (a < 0 || b < 0 || a === b) return true;
  return a < b ? t >= a && t < b : t >= a || t < b;
}

/** 'MM-DD' matches today (29 Feb is kept on 28 Feb in other years). @param {Date} now @param {string} md */
export function isBirthday(now, md) {
  const m = /^(\d{2})-(\d{2})$/.exec(String(md || ''));
  if (!m) return false;
  const mo = +m[1], d = +m[2]; // prettier-ignore
  const leap = new Date(now.getFullYear(), 1, 29).getMonth() === 1;
  const day = mo === 2 && d === 29 && !leap ? 28 : d;
  return now.getMonth() + 1 === mo && now.getDate() === day;
}

/**
 * @param {Looks} L @param {{now: Date, dark: boolean, album?: string | null, chosen: string, has: (id: string) => boolean}} s
 * @returns {{id: string, why: 'birthday' | 'album' | 'system' | 'time' | 'chosen'}}
 */
export function themeFor(L, s) {
  const ok = (/** @type {string} */ id) => !!id && s.has(id);
  if (isBirthday(s.now, L.birthday) && ok(L.birthdayTheme)) return { id: L.birthdayTheme, why: 'birthday' };
  const rule = s.album ? L.albums[s.album] : '';
  if (rule && ok(rule)) return { id: rule, why: 'album' };
  if (L.mode === 'system') {
    const id = s.dark ? L.dark : L.light;
    if (ok(id)) return { id, why: 'system' };
  }
  if (L.mode === 'time') {
    const id = isDay(s.now, L.dayStart, L.nightStart) ? L.light : L.dark;
    if (ok(id)) return { id, why: 'time' };
  }
  return { id: s.chosen, why: 'chosen' };
}

/** Milliseconds until the next minute at which a time schedule may switch. @param {Date} now @param {string[]} times */
export function nextSwitch(now, times) {
  const t = now.getHours() * 60 + now.getMinutes();
  const ms = times.map(minutes).filter((m) => m >= 0).map((m) => ((m - t + 1440) % 1440 || 1440) * 60000 - now.getSeconds() * 1000 - now.getMilliseconds());
  return ms.length ? Math.max(1000, Math.min(...ms)) : 3600000;
}
