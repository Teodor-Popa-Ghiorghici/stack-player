# 001 · App identity (FROZEN)

Date: 2026-12-10 · Prompt: B00

- appId `com.thestack.player`, productName `The Stack`, app name `The Stack`.
- Origin `stack://app/` (electron/resolve.js).
- These decide where settings and the library live (`<appData>/The Stack`) and the origin
  browser storage is keyed by. Changing any of them orphans every user's data.
- **Never change them.** Tests use `STACK_USER_DATA` for a throwaway profile instead.
