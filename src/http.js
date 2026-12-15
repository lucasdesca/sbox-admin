import fs from 'node:fs';
import path from 'node:path';
import { WEB_DIR } from './paths.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
};

export function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  // Everything comes from the panel itself, except the Workshop thumbnails (Steam). Inline styles are allowed: the UI
  // components position menus, dialogs and charts with style attributes, and a style cannot run code.
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: https://steamuserimages-a.akamaihd.net https://images.steamusercontent.com; style-src 'self' 'unsafe-inline'; media-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
}

export function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

export const fail = (res, status, error) => json(res, status, { error });

export function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('Body too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

/** decodeURIComponent that returns null on a malformed sequence (it throws URIError otherwise). */
export function safeDecode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

export function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    const value = i > 0 ? safeDecode(part.slice(i + 1).trim()) : null;
    if (value != null) out[part.slice(0, i).trim()] = value;
  }
  return out;
}

/** Static files of the web panel; unknown paths fall back to index.html (hash routing anyway). */
export function serveStatic(req, res) {
  const url = new URL(req.url, 'http://x');
  let rel = safeDecode(url.pathname);
  if (rel == null) return void res.writeHead(400).end();
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const full = path.resolve(WEB_DIR, '.' + rel);
  if (!full.startsWith(WEB_DIR + path.sep)) {
    res.writeHead(404).end();
    return;
  }
  fs.stat(full, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404).end('Not found');
      return;
    }
    const headers = {
      'Content-Type': TYPES[path.extname(full)] ?? 'application/octet-stream',
      // Built files under /assets carry a hash of their content in their name: a browser may keep them for good.
      'Cache-Control': rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'Accept-Ranges': 'bytes',
    };
    const send = (status, more, part) => {
      res.writeHead(status, { ...headers, ...more });
      fs.createReadStream(full, part).on('error', () => res.destroy()).pipe(res);
    };
    // A browser plays and loops the background video by asking for parts of the file.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (!range || (!range[1] && !range[2])) return send(200, { 'Content-Length': stat.size });
    const last = stat.size - 1;
    const start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), last) : last;
    if (start > end) return void res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end();
    send(206, { 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 }, { start, end });
  });
}

/** Tiny router: route(method, '/api/servers/:id', handler, { auth, perm }). */
export class Router {
  routes = [];

  add(method, pattern, handler, opts = {}) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    this.routes.push({ method, re, keys, handler, opts });
  }

  match(method, pathname) {
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const m = pathname.match(r.re);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, safeDecode(m[i + 1])]));
      if (Object.values(params).includes(null)) return null;
      return { route: r, params };
    }
    return null;
  }
}
