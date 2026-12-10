/* stack://app/ is the one permanent origin the player runs from. Browser storage is
   keyed by scheme+host, so it must never change (docs/decisions/001-app-identity.md). */
import { protocol } from 'electron';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { SCHEME, resolveRequest } from './resolve.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
};

/* No inline scripts, no eval, no remote origin. 'wasm-unsafe-eval' is kept out until
   a prompt needs WASM DSP; worklets load from 'self'. */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** Must run before app 'ready'. */
export function registerScheme() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}

/** @param {string} root */
export function handleScheme(root) {
  protocol.handle(SCHEME, async (req) => {
    /** @type {Record<string, string>} */
    const headers = { 'Content-Security-Policy': CSP, 'Cache-Control': 'no-store' };
    const file = resolveRequest(req.url, root);
    if (!file) return new Response('Not found', { status: 404, headers });
    try {
      const body = await readFile(file);
      headers['Content-Type'] =
        MIME[/** @type {keyof typeof MIME} */ (extname(file).toLowerCase())] ||
        'application/octet-stream';
      return new Response(body, { status: 200, headers });
    } catch {
      return new Response('Not found', { status: 404, headers });
    }
  });
}
