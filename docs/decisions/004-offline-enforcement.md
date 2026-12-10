# 004 · How "offline always" is enforced

Date: 2026-12-10 · Prompt: B00

- CSP `connect-src 'self' data: blob:` blocks page requests.
- `session.webRequest.onBeforeRequest` cancels every URL that is not `stack:`, `data:`,
  `blob:` or `devtools:`, and logs it (`blocked outbound request`). This also covers requests
  made from the main process through `net`.
- Chromium switches: `no-proxy-server`, `disable-background-networking`,
  `disable-component-update`, `disable-domain-reliability`; spellcheck dictionaries off.
- Proof: tests/e2e/shell.e2e.mjs records Chromium's own net-log and fails on any outbound host.
