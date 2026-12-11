# Edit mode (B19)

`createEditMode(api)` (handed to `mountLayout`). The wrench (`LAYOUT`, top right; `layout.edit`, Ctrl+Shift+L):

- A press on a button selects it (toolbar buttons, and handles laid over the face's buttons in the rack).
- Drag a button onto another toolbar (or back onto the face, for the face's own buttons); drag a command
  from the tray onto a toolbar to give it a button. Drops run `layout.move` / `layout.add`.
- Drag a yellow border between panels to resize them (`layout.resize`).
- The side panel (`panel.js`): layout picker, undo, redo, reset all, done; the inspector (`inspector.js`:
  label, press command, right-click command, up to two more commands in sequence, shape, fill, texture,
  icon, width, where it sits, hide, reset); the tray (hidden buttons, commands without a button); profiles.
- Test ids: `em-preset`, `em-undo`, `em-redo`, `em-reset-all`, `em-done`, `em-inspector`, `em-label`, `em-cmd`,
  `em-alt`, `em-then-0|1`, `em-shape|fill|texture|icon`, `em-where`, `em-hide`, `em-reset`, `em-tray-hidden`,
  `em-tray-commands`, `em-profile-name`, `em-profile-save`.
