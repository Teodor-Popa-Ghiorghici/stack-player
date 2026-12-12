/* Which profile plays (pure, B17): an album's own beats its genre's, a genre's beats the
   output device's, and the device's beats the default. Profiles are kept by id; names
   are what people see and may repeat. */

/** @typedef {import('./model.js').Profile} Profile */
/** @typedef {{genre?: string, album?: string, albumArtist?: string, artist?: string}} TrackLike */
/** @typedef {'album' | 'genre' | 'device' | 'default'} Why */

/** The key an album's override is kept under. @param {TrackLike | null | undefined} t */
export function albumKey(t) {
  if (!t || !t.album) return '';
  return `${(t.albumArtist || t.artist || '').trim().toLowerCase()}\u0001${t.album.trim().toLowerCase()}`;
}

/** @param {TrackLike | null | undefined} t */
export const genreKey = (t) => (t?.genre || '').split(/[;/]/)[0].trim().toLowerCase();

/**
 * @param {{profile: string, profiles: Record<string, unknown>, devices: Record<string, string>,
 *   albums: Record<string, string>, genres: Record<string, string>}} cfg
 * @param {{device: string, track: TrackLike | null}} now
 * @returns {{id: string, why: Why}}  id '' is flat
 */
export function pickProfile(cfg, now) {
  const has = (/** @type {string | undefined} */ id) => typeof id === 'string' && (id === '' || id in cfg.profiles);
  const a = albumKey(now.track);
  if (a && has(cfg.albums[a])) return { id: cfg.albums[a], why: 'album' };
  const g = genreKey(now.track);
  if (g && has(cfg.genres[g])) return { id: cfg.genres[g], why: 'genre' };
  const d = cfg.devices[now.device || ''];
  if (has(d)) return { id: /** @type {string} */ (d), why: 'device' };
  return { id: has(cfg.profile) ? cfg.profile : '', why: 'default' };
}

/** A new id for a profile named `name`, not yet in `profiles`. @param {string} name @param {Record<string, unknown>} profiles */
export function newId(name, profiles) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'profile';
  let id = base;
  for (let n = 2; id in profiles; n++) id = `${base}-${n}`;
  return id;
}

/**
 * Removes a profile and every place that pointed at it.
 * @template {{profile: string, profiles: Record<string, unknown>, devices: Record<string, string>, albums: Record<string, string>, genres: Record<string, string>}} C
 * @param {C} cfg @param {string} id @returns {C}
 */
export function dropProfile(cfg, id) {
  const keep = (/** @type {Record<string, string>} */ m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v !== id));
  const profiles = { ...cfg.profiles };
  delete profiles[id];
  return { ...cfg, profiles, profile: cfg.profile === id ? '' : cfg.profile, devices: keep(cfg.devices), albums: keep(cfg.albums), genres: keep(cfg.genres) };
}
