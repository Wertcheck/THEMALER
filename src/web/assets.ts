/** Loads public/ once, pre-compresses text and serves only those exact paths (no path traversal). */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, relative } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const types: Record<string, string> = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg',
  '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
};

export interface Resource { type: string; body: Buffer; br?: Buffer; gzip?: Buffer; etag: string }

export function resource(path: string, body: Buffer): Resource {
  const type = types[extname(path)] ?? 'application/octet-stream';
  const text = /^(text|application\/xml|image\/svg)/.test(type);
  return {
    type, body,
    ...(text ? { br: brotliCompressSync(body), gzip: gzipSync(body) } : {}),
    etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 16)}"`,
  };
}

export function loadAssets(directory: string): Map<string, Resource> {
  const assets = new Map<string, Resource>();
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !types[extname(entry.name)]) continue;
    const file = join(entry.parentPath, entry.name);
    const url = '/' + relative(directory, file).replaceAll('\\', '/');
    assets.set(url, resource(url, readFileSync(file)));
  }
  return assets;
}

export function sendResource(req: IncomingMessage, res: ServerResponse, item: Resource, cacheControl: string, status = 200) {
  const headers: Record<string, string> = { 'content-type': item.type, 'cache-control': cacheControl, etag: item.etag, vary: 'accept-encoding' };
  if (status === 200 && req.headers['if-none-match'] === item.etag) return void res.writeHead(304, headers).end();
  const accept = String(req.headers['accept-encoding'] ?? '');
  let body = item.body;
  if (item.br && /\bbr\b/.test(accept)) { body = item.br; headers['content-encoding'] = 'br'; }
  else if (item.gzip && /\bgzip\b/.test(accept)) { body = item.gzip; headers['content-encoding'] = 'gzip'; }
  headers['content-length'] = String(body.length);
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}
