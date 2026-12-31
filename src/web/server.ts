import { createServer } from 'node:http';
import { join } from 'node:path';
import { rootDir, type Settings } from '../infra/config.ts';
import { createApi, type Services } from './api.ts';
import { loadAssets, resource, sendResource, type Resource } from './assets.ts';
import { securityHeaders } from './http.ts';
import { renderHome } from './pages/home.ts';
import { renderImprint, renderNotFound, renderPrivacy, renderTerms } from './pages/legal.ts';

export function createApp(settings: Settings, services: Services, log: (message: string) => void = console.log) {
  const assets = loadAssets(join(rootDir, 'public'));
  const version = (path: string) => `${path}?v=${assets.get(path)?.etag.slice(1, 9) ?? '0'}`;
  const context = { settings, version };
  const origin = settings.company.publicOrigin;

  // Pages depend only on configuration, so they are rendered once.
  const page = (markup: { value: string }) => resource('/page.html', Buffer.from(markup.value));
  const pages = new Map<string, Resource>([
    ['/', page(renderHome(context))],
    ['/impressum', page(renderImprint(context))],
    ['/datenschutz', page(renderPrivacy(context))],
    ['/agb', page(renderTerms(context))],
  ]);
  const notFound = page(renderNotFound(context));

  const indexable = settings.production && origin;
  pages.set('/robots.txt', resource('/robots.txt', Buffer.from(
    indexable ? `User-agent: *\nDisallow: /api/\nSitemap: ${origin}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n')));
  if (indexable) {
    pages.set('/sitemap.xml', resource('/sitemap.xml', Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/impressum', '/datenschutz'].map((p) => `<url><loc>${origin}${p}</loc></url>`).join('')}</urlset>`)));
  }

  const api = createApi(services, { trustProxy: settings.trustProxy, publicOrigin: origin, log });
  const headers = securityHeaders(settings.production);

  const server = createServer((req, res) => {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    const url = req.url ?? '/';
    const path = url.split('?', 1)[0]!;
    if (path.startsWith('/api/')) return void api(req, res, path);
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405, { allow: 'GET, HEAD' }).end();
    const found = pages.get(path);
    if (found) return sendResource(req, res, found, 'no-cache');
    const asset = assets.get(path);
    if (asset) return sendResource(req, res, asset, url === version(path) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
    sendResource(req, res, notFound, 'no-cache', 404);
  });
  server.headersTimeout = 15_000;
  server.requestTimeout = 120_000;
  return server;
}
