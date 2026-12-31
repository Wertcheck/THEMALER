import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ServiceError } from '../core/errors.ts';

export function securityHeaders(production: boolean): Record<string, string> {
  return {
    'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'cross-origin-opener-policy': 'same-origin',
    ...(production ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}

export function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

export async function readBody(req: IncomingMessage, maxBytes: number, idleMs = 30_000): Promise<Buffer> {
  const tooLarge = () => new ServiceError(413, 'too_large', 'Die Datei bzw. Anfrage ist zu groß.');
  if (Number(req.headers['content-length'] ?? 0) > maxBytes) {
    req.resume(); // drain so the client can read the error response
    throw tooLarge();
  }
  const chunks: Buffer[] = [];
  let size = 0;
  // A stalled sender must not hold a slot until the overall request timeout.
  let idle = setTimeout(() => req.destroy(), idleMs);
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      idle.refresh();
      size += chunk.length;
      if (size > maxBytes) {
        req.resume();
        throw tooLarge();
      }
      chunks.push(chunk);
    }
  } finally {
    clearTimeout(idle);
  }
  return Buffer.concat(chunks);
}

/** In-memory only: the salted hash of the IP is never written to disk. */
const salt = randomBytes(16);

/** An IPv6 customer usually owns a whole /64, so that is what gets limited. */
export function networkOf(address: string): string {
  if (!address.includes(':') || address.includes('.')) return address;
  const [head = '', tail] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return full.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
}

export function clientKey(req: IncomingMessage, trustProxy: boolean): string {
  const forwarded = trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim() : '';
  return createHash('sha256').update(salt).update(networkOf(forwarded || req.socket.remoteAddress || '')).digest('base64url');
}

const MAX_KEYS = 20_000;

export function createRateLimiter(now: () => number = Date.now) {
  const hits = new Map<string, { count: number; reset: number }>();
  let swept = 0;
  return {
    /** `cost` allows budgets such as uploaded bytes. */
    take(key: string, max: number, windowMs: number, cost = 1): boolean {
      const time = now();
      if (hits.size >= MAX_KEYS && time - swept > 60_000) {
        swept = time;
        for (const [k, v] of hits) if (v.reset <= time) hits.delete(k);
      }
      let entry = hits.get(key);
      if (!entry || entry.reset <= time) {
        if (hits.size >= MAX_KEYS) hits.delete(hits.keys().next().value!);
        entry = { count: 0, reset: time + windowMs };
        hits.set(key, entry);
      }
      entry.count += cost;
      return entry.count <= max;
    },
  };
}
