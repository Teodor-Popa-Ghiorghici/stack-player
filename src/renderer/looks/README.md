# looks · theme schedule and rules, birthday, fonts per role, community folder, .wsz (B26)

- **Schedule** (`looks.schedule` cycles off / system / time): `system` wears `looks.light` or `looks.dark` with the OS
  mode; `time` wears light from `looks.dayStart` to `looks.nightStart` (local), dark otherwise. A theme picked by hand
  is remembered and comes back when no rule applies.
- **Per album** (`looks.album-theme`): the playing album wears the theme on now; again to clear (`looks.albums`).
- **Birthday** (`looks.birthday` 'MM-DD', `looks.birthdayTheme`): that day the app wears it and says happy birthday.
  Order: birthday, album rule, schedule, the user's own choice (src/shared/looks/schedule.js).
- **Fonts per role** (`looks.fonts`): interface, overlays, lyrics; any installed family name, the theme's fonts stay
  as fallbacks (src/shared/looks/fonts.js refuses anything but a plain name).
- **Community folder**: `<userData>/themes-community` is watched (electron/ipc/looks.js); a `.stacktheme` or `.wsz`
  dropped in is validated and appears in the theme list. `looks.community` says where the folder is.
- **Classic skins** (`looks.import-wsz`): colours from pledit.txt and viscolor.txt become a theme (bitmaps are not drawn).
- Test hook: `__stack.looks()` → `{why, chosen, community, added, birthday}`.
