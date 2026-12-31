import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { launchBlockers, loadSettings } from '../../src/infra/config.ts';
import { createRateLimiter, networkOf } from '../../src/web/http.ts';
import { operator, pdf, startApp, validInquiry } from '../helpers.ts';

describe('HTTP', () => {
  let app: Awaited<ReturnType<typeof startApp>>;
  before(async () => { app = await startApp(); });
  after(async () => { await app.stop(); });

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(app.url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

  test('pages carry security headers and compression', async () => {
    for (const path of ['/', '/impressum', '/datenschutz', '/agb']) {
      const res = await fetch(app.url + path, { headers: { 'accept-encoding': 'br' } });
      assert.equal(res.status, 200, path);
      assert.match(res.headers.get('content-security-policy')!, /default-src 'self'/);
      assert.ok(!res.headers.get('content-security-policy')!.includes('unsafe'));
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('content-encoding'), 'br');
      assert.equal(res.headers.get('set-cookie'), null);
    }
  });

  test('every local URL referenced by the pages exists', async () => {
    const seen = new Set<string>();
    for (const path of ['/', '/impressum', '/datenschutz', '/agb']) {
      const body = await (await fetch(app.url + path)).text();
      for (const m of body.matchAll(/(?:href|src|srcset)="([^"]+)"/g)) {
        for (const part of m[1]!.split(',')) {
          const url = part.trim().split(' ')[0]!;
          if (url.startsWith('/')) seen.add(url.split('#')[0]!);
        }
      }
      assert.doesNotMatch(body, /\sstyle="/, 'inline styles would violate the CSP');
      assert.doesNotMatch(body, /https?:\/\/(?!schema\.org|www\.w3\.org)[^"<\s]+\.(js|css|woff2)/, 'no third-party assets');
    }
    const css = await (await fetch(app.url + '/css/site.css')).text();
    for (const m of css.matchAll(/url\('([^']+)'\)/g)) seen.add(m[1]!);
    assert.ok(seen.size > 30);
    for (const url of seen) assert.equal((await fetch(app.url + url)).status, 200, url);
  });

  test('SEO basics; development is not indexable', async () => {
    const body = await (await fetch(app.url + '/')).text();
    assert.match(body, /<html lang="de">/);
    assert.equal(body.match(/<h1[\s>]/g)!.length, 1);
    assert.match(body, /<meta name="description" content=".{80,200}">/);
    assert.match(body, /noindex/);
    const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(body)![1]!);
    assert.equal(data['@graph'][1]['@type'], 'FAQPage');
    assert.match(await (await fetch(app.url + '/robots.txt')).text(), /Disallow: \//);
  });

  test('unknown paths and traversal attempts give 404', async () => {
    for (const path of ['/nope', '/../package.json', '/%2e%2e/package.json', '/css/..%2f..%2fpackage.json', '/config/company.json', '/var/themaler.sqlite']) {
      const status = await new Promise<number>((resolve) => {
        const u = new URL(app.url);
        request({ host: u.hostname, port: u.port, path }, (res) => { res.resume(); resolve(res.statusCode!); }).end();
      });
      assert.equal(status, 404, path);
    }
    assert.equal((await fetch(app.url + '/', { method: 'POST' })).status, 405);
  });

  test('full flow: draft, upload, submit, retry', async () => {
    const draft = await (await post('/api/v1/drafts', {})).json() as { draftId: string; token: string };
    const auth = { authorization: `Bearer ${draft.token}` };
    const upload = await fetch(`${app.url}/api/v1/drafts/${draft.draftId}/files`, { method: 'PUT', headers: { ...auth, 'x-file-name': encodeURIComponent('Grundriss ä.pdf') }, body: new Uint8Array(pdf()) });
    assert.equal(upload.status, 201);
    assert.equal(((await upload.json()) as { name: string }).name, 'Grundriss ä.pdf');
    const body = { ...validInquiry(), draftId: draft.draftId };
    const first = await post('/api/v1/inquiries', body, auth);
    assert.equal(first.status, 201);
    const { reference, estimate } = await first.json() as { reference: string; estimate: unknown };
    assert.equal(estimate, null);
    const retry = await post('/api/v1/inquiries', body, auth);
    assert.equal(retry.status, 200);
    assert.equal(((await retry.json()) as { reference: string }).reference, reference);
    assert.equal(app.service.get(operator, reference).documents.length, 1);
  });

  test('uploads cannot be read back over HTTP', async () => {
    const key = app.storedFiles()[0]!;
    for (const path of [`/uploads/${key}`, `/api/v1/drafts/${key}/files`]) assert.equal((await fetch(app.url + path)).status, 404);
  });

  test('error responses', async () => {
    const invalid = await post('/api/v1/inquiries', {});
    assert.equal(invalid.status, 422);
    assert.ok(((await invalid.json()) as any).error.fields.email);
    assert.equal((await post('/api/v1/inquiries', '{oops')).status, 400);
    assert.equal((await post('/api/v1/inquiries', '[1]')).status, 400);
    assert.equal((await fetch(app.url + '/api/v1/inquiries', { method: 'POST', body: 'a=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } })).status, 415);
    assert.equal((await post('/api/v1/inquiries', { x: 'y'.repeat(40_000) })).status, 413);
    assert.equal((await post('/api/v1/drafts', {}, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await post('/api/v1/drafts', {}, { origin: 'null' })).status, 403);
    assert.equal((await post('/api/v1/drafts', {}, { origin: app.url })).status, 201);
    assert.equal((await post('/api/v1/nothing', {})).status, 404);
    assert.equal(app.errors.length, 0);
  });

  test('oversized upload is refused', async () => {
    const draft = await (await post('/api/v1/drafts', {})).json() as { draftId: string; token: string };
    const res = await fetch(`${app.url}/api/v1/drafts/${draft.draftId}/files`, { method: 'PUT', headers: { authorization: `Bearer ${draft.token}` }, body: new Uint8Array(10 * 1024 * 1024 + 1) });
    assert.equal(res.status, 413);
  });

  test('uploads without a valid draft are refused before the body is read', async () => {
    const u = new URL(app.url);
    const status = await new Promise<number>((resolve) => {
      const req = request({ host: u.hostname, port: u.port, method: 'PUT', path: '/api/v1/drafts/00000000-0000-0000-0000-000000000000/files',
        headers: { authorization: `Bearer ${'x'.repeat(43)}`, 'content-length': '1000000' } }, (res) => { resolve(res.statusCode!); req.destroy(); });
      req.write('only the first bytes');
    });
    assert.equal(status, 404);
  });

  test('honeypot and rate limit', async () => {
    assert.equal((await post('/api/v1/inquiries', { ...validInquiry(), hp_field: 'bot' })).status, 422);
    let status = 0;
    for (let i = 0; i < 10 && status !== 429; i++) status = (await post('/api/v1/inquiries', validInquiry())).status;
    assert.equal(status, 429);
  });
});

test('appointments over HTTP: availability, request, retry, protection', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  const post = (body: unknown, headers: Record<string, string> = {}) => fetch(`${app.url}/api/v1/appointments`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const offer = await (await fetch(`${app.url}/api/v1/appointments/availability`)).json() as any;
  assert.deepEqual([offer.mode, offer.timeZone], ['request', 'Europe/Berlin']);
  const body = { type: 'phone_call', date: offer.days[0].date, window: offer.days[0].windows[0], name: 'T', email: 't@example.org', phone: '030 1234567', requestKey: 'k'.repeat(32) };
  assert.equal((await post(body, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post({ ...body, hp_field: 'bot' })).status, 422);
  const first = await post(body);
  assert.equal(first.status, 201);
  const result = await first.json() as any;
  assert.deepEqual(Object.keys(result).sort(), ['reference', 'status']);
  const retry = await post(body);
  assert.equal(retry.status, 200);
  assert.equal((await retry.json() as any).reference, result.reference);
  assert.equal(app.appointments.list(operator).length, 1);
  for (const path of ['', `/${result.reference}`]) assert.equal((await fetch(`${app.url}/api/v1/appointments${path}`)).status, 404, 'not readable');
  let status = 0;
  for (let i = 0; i < 10 && status !== 429; i++) status = (await post({})).status;
  assert.equal(status, 429);
  assert.equal(app.errors.length, 0);
});

test('rate limiter window resets', () => {
  let time = 0;
  const limiter = createRateLimiter(() => time);
  assert.ok(limiter.take('a', 1, 100));
  assert.ok(!limiter.take('a', 1, 100));
  time = 100;
  assert.ok(limiter.take('a', 1, 100));
});

test('production is blocked while mandatory information is missing', () => {
  const blockers = launchBlockers(loadSettings({ NODE_ENV: 'production' }));
  assert.ok(blockers.some((b) => b.includes('legalName')));
  assert.ok(blockers.some((b) => b.includes('Rechtstexte')));
  assert.ok(blockers.some((b) => b.includes('NOTIFY_WEBHOOK_URL')));
});

test('no gap in the legal pages survives the launch check', async () => {
  const app = await startApp({ settings: (s) => {
    for (const key of ['legalName', 'legalForm', 'representative', 'street', 'postalCode', 'city', 'chamberOfCrafts', 'professionalTitle', 'disputeResolutionStatement'] as const) s.company[key] = 'Angabe';
    Object.assign(s.company, { phone: '+49 30 1234567', email: 'test@example.org', publicOrigin: 'https://example.org', legalTextsApproved: true, privacy: { hosting: 'A', processors: 'B', backups: null } });
    Object.assign(s, { webhookUrl: 'https://example.org/x', trustProxyDeclared: true });
    assert.deepEqual(launchBlockers(s).map((b) => b.match(/"(.*?)"/)?.[1]), ['privacy.backups']);
    s.company.privacy.backups = 'C';
    assert.deepEqual(launchBlockers(s), []);
  } });
  try {
    for (const path of ['/impressum', '/datenschutz']) assert.doesNotMatch(await (await fetch(app.url + path)).text(), /class="placeholder"/, path);
  } finally { await app.stop(); }
});

test('production pages show no development placeholders for testimonials and escape configuration', async () => {
  const app = await startApp({ settings: (s) => {
    s.production = true;
    s.company.publicOrigin = 'https://example.org';
    s.company.phone = '"><script>x</script>';
    s.company.legalName = '</script><script>alert(1)</script>';
  } });
  try {
    const body = await (await fetch(app.url + '/')).text();
    assert.doesNotMatch(body, /Platzhalter|Entwicklungsmodus|<script>x|<script>alert/);
    assert.match(body, /<link rel="canonical" href="https:\/\/example.org\/">/);
    assert.match(await (await fetch(app.url + '/sitemap.xml')).text(), /example\.org\/impressum/);
  } finally {
    await app.stop();
  }
});

test('IPv6 clients are limited per /64', () => {
  assert.equal(networkOf('2001:db8:1:2:aaaa::1'), networkOf('2001:0db8:0001:0002:bbbb:cccc:dddd:eeee'));
  assert.notEqual(networkOf('2001:db8:1:2::1'), networkOf('2001:db8:1:3::1'));
  assert.equal(networkOf('203.0.113.7'), '203.0.113.7');
});
