import { appointmentsActive, callNumber, type Settings } from '../../infra/config.ts';
import { html, raw, type Raw } from '../html.ts';

export interface Context { settings: Settings; version: (path: string) => string }

const icons = {
  roller: '<rect x="3" y="3" width="14" height="6" rx="1.5"/><path d="M17 6h3v6h-8v3"/><rect x="10.5" y="15" width="3" height="7" rx="1"/>',
  house: '<path d="M3 11 12 3.5 21 11"/><path d="M5.5 9.5V21h13V9.5"/>',
  sheet: '<path d="M6 3h12v18H6z"/><path d="M10 3v18M14 3v18"/>',
  brush: '<path d="M14 3l7 7-8 4-3-3z"/><path d="M10 11l-6 7a2 2 0 0 0 3 3l6-7"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12.5 9 5 9-5M3 17l9 5 9-5"/>',
  diamond: '<path d="M6 4h12l4 6-10 11L2 10z"/><path d="M2 10h20M9 4l-1 6 4 11 4-11-1-6"/>',
  check: '<path d="m4 12.5 5 5L20 6.5"/>',
  arrow: '<path d="M4 12h16M14 6l6 6-6 6"/>',
  phone: '<path d="M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4"/>',
  drag: '<path d="m9 7-5 5 5 5M15 7l5 5-5 5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M3.5 10h17M8 2.5v5M16 2.5v5"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="1.5"/><path d="m3.5 7 8.5 6.5L20.5 7"/>',
  pin: '<path d="M12 21.5s7-6.6 7-11.8A7 7 0 0 0 5 9.7c0 5.2 7 11.8 7 11.8z"/><circle cx="12" cy="9.7" r="2.5"/>',
  file: '<path d="M6 3h8l4.5 4.5V21H6z"/><path d="M14 3v5h4.5"/>',
  shield: '<path d="M12 3c2.5 1.8 5 2.6 8 2.8v5.7c0 4.7-3 7.9-8 9.7-5-1.8-8-5-8-9.7V5.8c3-.2 5.5-1 8-2.8z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  scales: '<path d="M12 3.5v17M8 20.5h8M4.5 6.5h15"/><path d="m5.5 6.5-3 7h6zM18.5 6.5l-3 7h6z"/><path d="M2.5 13.5a3 3 0 0 0 6 0M15.5 13.5a3 3 0 0 0 6 0"/>',
  leaf: '<path d="M5 19C3 9 9 4.5 20 4c.5 10-4 16-12.5 14.5"/><path d="M3.5 21.5C6 15.5 9.5 12 14.5 9.5"/>',
  hands: '<path d="m2.5 8 4-3.5 5 2 5.5-2 4.5 4-2.5 5.5"/><path d="m11.5 6.5-3.5 4c1 1.5 2.8 1.3 4 0l1-1 6 5.5c.8 1.8-1 2.8-2.2 1.8M4.5 12l5.5 6c.9.8 2.2.2 2.2-.8M14.5 14.5l2.3 2.3c.4 1.7-1.3 2.3-2.3 1.5l-1.7-1.6"/>',
  menu: '<path d="M3 7h18M3 12h18M3 17h18"/>',
} as const;

export const icon = (name: keyof typeof icons) =>
  raw(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icons[name]}</svg>`);

export const logo = (context: Context, variant: '' | '-light' = '') =>
  html`<img class="logo" src="${context.version(`/logo${variant}.svg`)}" width="1828" height="420" alt="THEMALER">`;

/** "+49 (0)30 …": the bracketed zero must not be dialled after a country code. */
export const telHref = (phone: string) => `tel:${phone.replace(/^((?:\+|00).*?)\(0\)/, '$1').replace(/(?!^\+)[^0-9]/g, '')}`;

const nav = [['/#leistungen', 'Leistungen'], ['/#projekte', 'Projekte'], ['/#ablauf', 'Ablauf'], ['/#faq', 'FAQ'], ['/#kontakt', 'Kontakt']] as const;

/** The way to reach us is planned but not configured yet: say so instead of leading nowhere. */
const missing = (name: 'phone' | 'mail' | 'pin', label: string, note: string) => html`
<button type="button" class="round" popovertarget="no-${name}-footer" aria-label="${label}" title="${label}">${icon(name)}</button>
<div class="popover popover-low" id="no-${name}-footer" popover><p>${note}</p><a class="text-action" href="/#anfrage">Projekt anfragen</a></div>`;

interface PageOptions { path: string; title: string; description: string; head?: Raw; scripts?: string[]; noindex?: boolean }

export function layout(context: Context, options: PageOptions, content: Raw): Raw {
  const { settings, version } = context;
  const c = settings.company;
  const dev = !settings.production;
  const links = nav.map(([href, label]) => html`<li><a href="${href}">${label}</a></li>`);
  const number = callNumber(c);
  const appointments = appointmentsActive(settings);
  // Icons only; the name for screen readers and the tooltip carry the words and the number.
  const direct = html`<div class="header-icons">
    ${appointments ? html`<a class="icon-button" href="/#termin" data-appointment aria-haspopup="dialog" aria-label="Termin vereinbaren" title="Termin vereinbaren">${icon('calendar')}</a>` : ''}
    ${number ? html`<a class="icon-button" href="${telHref(number)}" aria-label="Jetzt anrufen: ${number}" title="Jetzt anrufen: ${number}">${icon('phone')}</a>`
      : html`<button type="button" class="icon-button" popovertarget="no-phone" aria-label="Telefon" title="Telefon">${icon('phone')}</button>
    <div class="popover" id="no-phone" popover><p>Telefonisch sind wir noch nicht erreichbar.</p>${appointments ? html`<a class="text-action" href="/#termin" data-appointment>${icon('calendar')}Termin vereinbaren</a>` : ''}</div>`}
  </div>`;

  return html`<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${options.title}</title>
<meta name="description" content="${options.description}">
<meta name="theme-color" content="#f7f4ee">
${(dev || options.noindex) ? raw('<meta name="robots" content="noindex, nofollow">') : ''}
${c.publicOrigin ? html`<link rel="canonical" href="${c.publicOrigin}${options.path}">` : ''}
<meta property="og:type" content="website">
<meta property="og:locale" content="de_DE">
<meta property="og:title" content="${options.title}">
<meta property="og:description" content="${options.description}">
${c.publicOrigin ? html`<meta property="og:url" content="${c.publicOrigin}${options.path}"><meta property="og:image" content="${c.publicOrigin}/img/og.jpg">` : ''}
<link rel="icon" href="${version('/favicon.svg')}" type="image/svg+xml">
<link rel="preload" href="/fonts/archivo-latin-wdth-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/instrument-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${version('/css/site.css')}">
<link rel="stylesheet" href="${version('/css/motion.css')}">
<script type="module" src="${version('/js/site.js')}"></script>
<script type="module" src="${version('/js/motion.js')}"></script>
${(options.scripts ?? []).map((s) => html`<script type="module" src="${version(s)}"></script>`)}
${options.head}
</head>
<body>
<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<header class="header">
  <a class="brand" href="/" aria-label="THEMALER – Startseite">${logo(context)}</a>
  <nav class="nav" aria-label="Hauptnavigation"><ul>${links}</ul></nav>
  <a class="button button-ink header-cta${options.path === '/' ? ' resting' : ''}" href="/#anfrage">Projekt anfragen ${icon('arrow')}</a>
  ${direct}
  <details class="menu">
    <summary aria-label="Menü">${icon('menu')}${icon('close')}</summary>
    <nav aria-label="Mobile Navigation"><ul>${links}<li><a href="/#anfrage">Projekt anfragen</a></li>${appointments ? html`<li><a href="/#termin" data-appointment>Termin vereinbaren</a></li>` : ''}${number ? html`<li><a href="${telHref(number)}">Jetzt anrufen: ${number}</a></li>` : ''}</ul></nav>
  </details>
</header>
<main id="inhalt" tabindex="-1">
${content}
</main>
<footer class="footer">
  <div class="footer-brand">
    <a class="brand" href="/" aria-label="THEMALER – Startseite">${logo(context)}</a>
    <p class="claim">Ihr moderner Malerbetrieb</p>
    <p>Professionelle Malerarbeiten für Privat und Gewerbe – zuverlässig, sauber und termingerecht.</p>
    <ul class="values">
      <li>${icon('shield')}Qualität &amp; Sorgfalt</li>
      <li>${icon('calendar')}Zuverlässige Termine</li>
      <li>${icon('hands')}Persönliche Beratung</li>
    </ul>
  </div>
  <nav class="footer-links" aria-labelledby="f-nav"><h2 id="f-nav">Navigation</h2><ul>${nav.map(([href, label]) => html`<li><a href="${href}">${label}${icon('right')}</a></li>`)}</ul></nav>
  <nav class="footer-links footer-service" aria-labelledby="f-service"><h2 id="f-service">Service</h2><ul>
    ${appointments ? html`<li><a href="/#termin" data-appointment aria-haspopup="dialog">${icon('calendar')}Termin vereinbaren${icon('right')}</a></li>` : ''}
    <li><a href="/impressum">${icon('file')}Impressum${icon('right')}</a></li>
    <li><a href="/datenschutz">${icon('shield')}Datenschutz${icon('right')}</a></li>
    <li><a href="/agb">${icon('scales')}Vertragshinweise${icon('right')}</a></li>
    ${c.socialLinks.map((s) => html`<li><a href="${s.url}" rel="noopener noreferrer">${s.label}${icon('right')}</a></li>`)}
  </ul></nav>
  <div class="footer-end">
    <p class="privacy">${icon('leaf')}<span>Diese Website setzt keine Cookies<br>und kein Tracking ein.</span></p>
    ${c.legalName ? html`<p>${[c.legalName, c.city].filter(Boolean).join(' · ')}</p>` : ''}
    <ul class="reach">
      <li>${number ? html`<a class="round" href="${telHref(number)}" aria-label="Jetzt anrufen: ${number}" title="Jetzt anrufen: ${number}">${icon('phone')}</a>` : missing('phone', 'Telefon', 'Telefonisch sind wir noch nicht erreichbar.')}</li>
      <li>${c.email ? html`<a class="round" href="mailto:${c.email}" aria-label="E-Mail an ${c.email}" title="E-Mail an ${c.email}">${icon('mail')}</a>` : missing('mail', 'E-Mail', 'Eine E-Mail-Adresse ist noch nicht hinterlegt.')}</li>
      <li>${c.street && c.city ? html`<a class="round" href="/impressum" aria-label="Anschrift: ${c.street}, ${c.city}" title="${c.street}, ${c.city}">${icon('pin')}</a>` : missing('pin', 'Anschrift', 'Eine Anschrift ist noch nicht hinterlegt.')}</li>
    </ul>
  </div>
</footer>
</body>
</html>`;
}
