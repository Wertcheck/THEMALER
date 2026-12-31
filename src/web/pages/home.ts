import {
  contactPreferences, customerTypes, propertyTypes, services, surfaceConditions, timeframes, uploadLimits,
} from '../../core/catalog.ts';
import { callNumber } from '../../infra/config.ts';
import { html, raw, type Raw } from '../html.ts';
import { appointmentAction, appointmentDialog, callAction, siteVisitButton, siteVisitPossible } from './contact.ts';
import { icon, layout, telHref, type Context } from './layout.ts';

const steps = ['Leistung', 'Projekt', 'Fotos', 'Ort & Zeit', 'Kontakt', 'Prüfen'];

const field = (name: string, label: string, control: Raw, optional = false) => html`
<div class="field">
  <label for="f-${name}">${label}${optional ? raw(' <span class="optional">optional</span>') : ''}</label>
  ${control}
  <p class="error" id="e-${name}" hidden></p>
</div>`;

const select = (name: string, options: readonly { id: string; label: string }[]) => html`
<select id="f-${name}" name="${name}" required aria-describedby="e-${name}">
  <option value="">Bitte wählen</option>
  ${options.map((o) => html`<option value="${o.id}">${o.label}</option>`)}
</select>`;

const input = (name: string, extra = '', required = false) =>
  html`<input id="f-${name}" name="${name}" aria-describedby="e-${name}" ${raw(extra)}${required ? raw(' required') : ''}>`;

const radios = (name: string, legend: string, options: readonly { id: string; label: string }[], checked: string) => html`
<fieldset class="segmented" data-group="${name}">
  <legend>${legend}</legend>
  ${options.map((o) => html`<label><input type="radio" name="${name}" value="${o.id}"${o.id === checked ? raw(' checked') : ''}><span>${o.label}</span></label>`)}
  <p class="error" id="e-${name}" hidden></p>
</fieldset>`;

const stepPanel = (index: number, title: string, body: Raw) => html`
<section class="step" data-step="${index}" aria-labelledby="s-${index}"${index > 1 ? raw(' hidden') : ''}>
  <h3 id="s-${index}" tabindex="-1">${title}</h3>
  ${body}
</section>`;

function wizard(context: Context) {
  const { company } = context.settings;
  const number = callNumber(company);
  const direct = (label: string) => {
    const actions = [appointmentAction(context), callAction(context)];
    return actions.some(Boolean) ? html`<p>${label}</p>${actions}` : '';
  };
  return html`
<div class="wizard" id="anfrage">
  <p class="eyebrow">Kostenvoranschlag anfragen</p>
  <h2>Ihr Projekt in ${steps.length} Schritten.</h2>
  <ol class="progress">${steps.map((s, i) => html`<li${i === 0 ? raw(' aria-current="step"') : ''}><span class="num">${i + 1}</span><span class="label">${s}</span></li>`)}</ol>
  <noscript><p class="notice">Für das Anfrageformular wird JavaScript benötigt.${number ? html` Rufen Sie uns an: <a href="${telHref(number)}">${number}</a>.` : ''}${company.email ? html` Schreiben Sie uns an <a href="mailto:${company.email}">${company.email}</a>.` : ''}</p></noscript>
  <form id="wizard" method="post" action="/" novalidate data-max-files="${uploadLimits.maxFiles}" data-max-file="${uploadLimits.maxFileBytes}" data-max-total="${uploadLimits.maxTotalBytes}">
    ${stepPanel(1, 'Welche Leistungen?', html`
      <p class="hint">Mehrfachauswahl</p>
      <div class="tiles" data-group="services" role="group" aria-labelledby="s-1" aria-describedby="e-services">
        ${services.map((s) => html`<label class="tile"><input type="checkbox" name="services" value="${s.id}"><span>${icon(s.icon)}<b>${s.label}</b></span></label>`)}
      </div>
      <p class="error" id="e-services" hidden></p>`)}

    ${stepPanel(2, 'Beschreiben Sie Ihr Projekt', html`
      ${field('propertyType', 'Art des Objekts', select('propertyType', propertyTypes))}
      ${field('rooms', 'Räume bzw. Bereiche', input('rooms', 'maxlength="200"'), true)}
      <div class="row">
        ${field('areaSqm', 'Fläche in m²', input('areaSqm', 'inputmode="decimal" maxlength="8"'), true)}
        ${field('dimensions', 'Maße', input('dimensions', 'maxlength="200"'), true)}
      </div>
      ${field('condition', 'Zustand der Oberflächen', select('condition', surfaceConditions))}
      ${field('finish', 'Gewünschte Ausführung', html`<textarea id="f-finish" name="finish" rows="2" maxlength="500" aria-describedby="e-finish"></textarea>`, true)}
      ${field('requirements', 'Besondere Anforderungen', html`<textarea id="f-requirements" name="requirements" rows="2" maxlength="2000" aria-describedby="e-requirements"></textarea>`, true)}`)}

    ${stepPanel(3, 'Fotos und Unterlagen', html`
      <label class="dropzone">
        <input type="file" id="f-files" aria-describedby="e-files" multiple accept="${[...uploadLimits.accept, '.heic'].join(',')}">
        ${icon('upload')}<b>Dateien auswählen oder hierher ziehen</b>
        <small>Optional · JPG, PNG, WebP, HEIC, PDF · je 10 MB, zusammen 40 MB, höchstens ${uploadLimits.maxFiles}</small>
      </label>
      <ul class="files" id="files"></ul>
      <p class="error" id="e-files" role="alert" hidden></p>
      <p class="hint">Dateien werden beim Auswählen übertragen und nach 24 Stunden gelöscht, wenn Sie nicht absenden. Bitte keine Personen oder Ausweisdokumente fotografieren. <a href="/datenschutz" target="_blank" rel="noopener">Datenschutz</a></p>`)}

    ${stepPanel(4, 'Wo und wann?', html`
      <div class="row row-plz">
        ${field('postalCode', 'PLZ', input('postalCode', 'inputmode="numeric" autocomplete="postal-code" maxlength="5"', true))}
        ${field('city', 'Ort', input('city', 'autocomplete="address-level2" maxlength="100"', true))}
      </div>
      ${field('street', 'Straße und Hausnummer', input('street', 'autocomplete="street-address" maxlength="150"'), true)}
      ${field('timeframe', 'Gewünschter Zeitraum', select('timeframe', timeframes))}`)}

    ${stepPanel(5, 'Wie erreichen wir Sie?', html`
      ${radios('customerType', 'Ich frage an als', customerTypes, 'private')}
      <div data-business hidden>${field('company', 'Firma', input('company', 'autocomplete="organization" maxlength="150"'))}</div>
      ${field('name', 'Name', input('name', 'autocomplete="name" maxlength="100"', true))}
      ${field('email', 'E-Mail', input('email', 'type="email" autocomplete="email" maxlength="254"', true))}
      ${radios('preferredChannel', 'Bevorzugter Kontaktweg', contactPreferences, 'email')}
      ${field('phone', 'Telefon', input('phone', 'type="tel" autocomplete="tel" maxlength="30"'), true)}
      <div class="trap" aria-hidden="true"><label>Feld leer lassen<input name="hp_field" tabindex="-1" autocomplete="off"></label></div>`)}

    ${stepPanel(6, 'Zusammenfassung', html`
      <dl class="summary" id="summary"></dl>
      <div class="estimate" id="estimate" aria-live="polite"></div>
      <p class="hint">Ihre Anfrage ist unverbindlich und kostet Sie nichts, solange nichts anderes ausdrücklich vereinbart wird. Ein Vertrag entsteht erst, wenn Sie ein verbindliches Angebot annehmen. Wir verarbeiten Ihre Angaben zur Bearbeitung der Anfrage, siehe <a href="/datenschutz" target="_blank" rel="noopener">Datenschutzhinweise</a>.</p>`)}

    <p class="error form-error" id="form-error" role="alert" hidden></p>
    <div class="actions">
      <button type="button" class="button button-ghost" data-back hidden>Zurück</button>
      <button type="button" class="button button-accent" data-next disabled>Projekt planen ${icon('arrow')}</button>
      <button type="submit" class="button button-accent" data-submit hidden disabled>Unverbindlich anfragen</button>
    </div>
    ${siteVisitButton(context)}
    <div class="direct" data-direct hidden>${direct('Lieber persönlich klären?')}</div>
  </form>
  <div class="done" id="done" hidden>
    <span class="done-mark">${icon('check')}</span>
    <h3 tabindex="-1">Vielen Dank, Ihre Anfrage ist eingegangen.</h3>
    <p>Ihre Vorgangsnummer: <strong class="reference" id="reference"></strong></p>
    <p>Bitte notieren Sie sich diese Nummer. Wir prüfen Ihre Angaben und melden uns bei Ihnen.</p>
    <div class="direct">${direct('Gleich einen Wunschtermin nennen?')}</div>
    <button type="button" class="button button-ghost" data-again>Weitere Anfrage stellen</button>
  </div>
  <ul class="assurances">
    <li>${icon('lock')} ${company.claims.freeEstimate ? 'Kostenlos' : 'Ohne Registrierung'}</li>
    <li>Persönlich geprüft</li>
  </ul>
</div>`;
}

const picture = (context: Context, name: string, widths: number[], sizes: string, width: number, height: number, alt: string, attrs = 'loading="lazy" decoding="async"') => {
  const set = (ext: string) => widths.map((w) => `${context.version(`/img/${name}-${w}.${ext}`)} ${w}w`).join(', ');
  return html`<picture>
    <source type="image/avif" srcset="${set('avif')}" sizes="${sizes}">
    <source type="image/webp" srcset="${set('webp')}" sizes="${sizes}">
    <img src="${context.version(`/img/${name}-${widths[0]}.webp`)}" width="${width}" height="${height}" alt="${alt}" ${raw(attrs)}>
  </picture>`;
};

function hero(context: Context) {
  const set = (name: string, widths: number[], ext: string) => widths.map((w) => `${context.version(`/img/${name}-${w}.${ext}`)} ${w}w`).join(', ');
  const alt = 'Maler streicht in einem Altbauzimmer mit Stuckdecke eine Wand mit der Teleskoprolle; daneben Holzleiter, Farbeimer und abgedeckte Möbel';
  const points = ['Malerarbeiten mit Anspruch', 'Klar geplant', 'Sauber umgesetzt', context.settings.company.claims.freeEstimate ? 'Kostenlos und unverbindlich' : 'Innen und außen'];
  return html`
<section class="hero" aria-labelledby="hero-title">
  <div class="hero-copy">
    <p class="eyebrow eyebrow-rule">Ihr moderner Malerbetrieb</p>
    <h1 id="hero-title"><em>Qualität,</em> <br>die man sieht.</h1>
    <ul class="points">${points.map((p) => html`<li>${icon('check')}${p}</li>`)}</ul>
  </div>
  <div class="hero-media">
    <picture>
      <source media="(max-width: 760px)" type="image/avif" srcset="${set('hero-mobile', [480, 800, 1200], 'avif')}" sizes="100vw">
      <source media="(max-width: 760px)" type="image/webp" srcset="${set('hero-mobile', [480, 800, 1200], 'webp')}" sizes="100vw">
      <source type="image/avif" srcset="${set('hero', [960, 1670], 'avif')}" sizes="(min-width: 1100px) 70vw, 100vw">
      <source type="image/webp" srcset="${set('hero', [960, 1670], 'webp')}" sizes="(min-width: 1100px) 70vw, 100vw">
      <img src="${context.version('/img/hero-960.webp')}" width="1670" height="940" alt="${alt}" fetchpriority="high">
    </picture>
  </div>
  ${wizard(context)}
</section>`;
}

function serviceSection() {
  return html`
<section class="services" id="leistungen" aria-labelledby="h-services">
  <h2 id="h-services">Unsere<br>Leistungen.</h2>
  <ul>${services.map((s) => html`
    <li><a href="#anfrage" data-service="${s.id}">${icon(s.icon)}<span><b>${s.label}</b><small>${s.hint}</small></span><span class="picked" hidden>${icon('check')}<span class="sr">Ausgewählt</span></span></a></li>`)}
  </ul>
</section>`;
}

function processSection() {
  const items = [
    ['Leistung wählen', 'Wählen Sie aus, was Sie vorhaben.'],
    ['Projekt beschreiben', 'Fläche, Zustand und auf Wunsch Fotos.'],
    ['Persönliche Rückmeldung', 'Wir prüfen Ihre Angaben und klären offene Fragen.'],
    ['Verbindliches Angebot', 'Erst Ihre Annahme führt zum Auftrag.'],
  ];
  return html`
<section class="process" id="ablauf" aria-labelledby="h-process">
  <h2 id="h-process">So einfach<br>geht’s.</h2>
  <ol data-paint="steps">${items.map(([t, d]) => html`<li><h3>${t}</h3><p>${d}</p></li>`)}</ol>
</section>`;
}

function compareSection(context: Context) {
  const visual = context.settings.content.beforeAfter.kind === 'visualisation';
  const alt = (state: string) => state === 'Vorher' ? 'Vorher: leerer Raum mit abgeplatzter Farbe, Riss in der Wand und fleckiger Decke' : 'Nachher: derselbe Raum mit glatten, hell gestrichenen Wänden und Decke';
  return html`
<section class="compare-section" aria-labelledby="h-compare">
  <div class="compare-copy">
    <h2 id="h-compare">Der Unterschied liegt im Untergrund.</h2>
    <div>
      <p><span class="slide-hint">Ziehen Sie den Regler. </span>Links der schadhafte Ausgangszustand, rechts die fertige Fläche.</p>
      ${visual ? raw('<p class="hint">Symbolbilder, kein Kundenprojekt.</p>') : ''}
    </div>
  </div>
  <div class="compare" data-compare data-paint="sweep">
    ${picture(context, 'after', [480, 960, 1670], '(max-width: 760px) 134vw, 100vw', 1670, 940, alt('Nachher'))}
    <span class="tag tag-after" aria-hidden="true">Nachher</span>
    <div class="compare-before">${picture(context, 'before', [480, 960, 1670], '(max-width: 760px) 134vw, 100vw', 1670, 940, alt('Vorher'))}<span class="tag tag-before" aria-hidden="true">Vorher</span></div>
    <input type="range" min="0" max="100" value="50" step="1" aria-label="Vergleichsregler: Anteil des Vorher-Bildes" aria-valuetext="50 Prozent Vorher, 50 Prozent Nachher">
    <span class="compare-handle" aria-hidden="true">${icon('drag')}</span>
  </div>
  <a class="button button-accent inline-cta" href="#anfrage">Projekt anfragen ${icon('arrow')}</a>
</section>`;
}

function referenceSection(context: Context) {
  const { references } = context.settings.content;
  const allVisual = references.every((r) => r.kind === 'visualisation');
  return html`
<section class="references" id="projekte" aria-labelledby="h-references">
  <div>
    <h2 id="h-references">${allVisual ? raw('Gestaltungs&shy;beispiele.') : raw('Ausgewählte<br>Projekte.')}</h2>
    ${allVisual ? raw('<p class="hint">Symbolbilder, keine Kundenprojekte.</p>') : ''}
  </div>
  <ul>${references.map((r) => html`
    <li><figure>
      <div class="example" data-paint="stroke">${picture(context, r.image, r.widths ?? [r.width], r.widths ? '(max-width: 760px) 75vw, 32vw' : '(max-width: 760px) 75vw, 20vw', r.width, r.height, `${r.title}${r.kind === 'visualisation' ? ' (Visualisierung)' : ''}`)}</div>
      <figcaption><b>${r.title}</b><small>${r.category}${r.kind === 'visualisation' ? ' · Visualisierung' : ''}</small></figcaption>
    </figure></li>`)}
  </ul>
</section>`;
}

function qualitySection(context: Context) {
  const items = [
    ...(context.settings.company.claims.masterBusiness ? [['Meisterbetrieb', 'Fachlich geführt und verantwortet.']] : []),
    ['Gründliche Vorbereitung', 'Abdecken, Abkleben und Untergrund prüfen, bevor Farbe fließt.'],
    ['Klare Absprachen', 'Leistungsumfang und Material werden vorab festgehalten.'],
    ['Persönliche Betreuung', 'Rückfragen klären Sie direkt mit uns.'],
    ['Saubere Übergabe', 'Gemeinsame Abnahme und eine aufgeräumte Baustelle.'],
  ];
  return html`
<section class="quality" aria-labelledby="h-quality">
  <h2 id="h-quality">Warum THEMALER?</h2>
  <ul>${items.map(([t, d]) => html`<li><h3>${t}</h3><p>${d}</p></li>`)}</ul>
</section>`;
}

function testimonialSection(context: Context) {
  const approved = context.settings.content.testimonials.filter((t) => t.approvedAt && t.consentReference);
  if (approved.length === 0) return ''; // only real, approved voices are ever shown
  return html`
<section class="testimonials" aria-labelledby="h-testimonials">
  <h2 id="h-testimonials">Kundenstimmen</h2>
  ${approved.map((t) => html`<figure><blockquote><p>„${t.quote}“</p></blockquote><figcaption>${t.author}</figcaption></figure>`)}
  <p class="hint">Veröffentlicht mit Einwilligung. Die Bewertungen wurden uns direkt übermittelt; eine darüber hinausgehende Prüfung findet nicht statt.</p>
</section>`;
}

export function faqEntries(context: Context): [string, string][] {
  const { claims } = context.settings.company;
  return [
    ['Ist meine Anfrage verbindlich?', 'Nein. Mit der Anfrage gehen Sie keine Verpflichtung ein. Ein Vertrag entsteht erst, wenn Sie ein konkretes Angebot annehmen.'],
    ['Was kostet die Anfrage?', claims.freeEstimate
      ? 'Die Anfrage und unser Kostenvoranschlag sind für Sie kostenlos.'
      : 'Das Absenden der Anfrage kostet nichts. Sollte für eine ausführliche Kalkulation oder Besichtigung eine Vergütung anfallen, sagen wir Ihnen das vorher; ohne Ihre ausdrückliche Zustimmung entstehen keine Kosten.'],
    ['Warum sehe ich nicht sofort einen Preis?', 'Untergrund, Zugänglichkeit und Ausführung bestimmen den Aufwand. Eine Zahl zeigen wir nur, wenn sie auf geprüften Kalkulationswerten beruht – und auch dann ausdrücklich als unverbindliche Schätzung.'],
    ['Muss ich Fotos hochladen?', 'Nein. Fotos helfen uns aber, den Aufwand besser einzuschätzen und gezielter nachzufragen.'],
    ['Kann jemand vorbeikommen?', siteVisitPossible(context)
      ? 'Ja. Nennen Sie uns über die Terminanfrage Ihren Wunschtermin. Fest ist er, sobald wir ihn bestätigt haben.'
      : claims.onSiteConsultation ? 'Ja. Schreiben Sie den Wunsch in Ihrer Anfrage unter „Besondere Anforderungen“, wir stimmen den Termin dann mit Ihnen ab.'
      : 'Zurzeit bieten wir keine Besichtigungen über das Formular an.'],
    ['Was passiert mit meinen Daten?', 'Wir verwenden sie zur Bearbeitung Ihrer Anfrage. Die Website kommt ohne Cookies und Tracking aus. Einzelheiten stehen in den Datenschutzhinweisen.'],
  ];
}

function faqSection(context: Context) {
  return html`
<section class="faq" id="faq" aria-labelledby="h-faq">
  <h2 id="h-faq">Häufige<br>Fragen.</h2>
  <div>${faqEntries(context).map(([q, a]) => html`<details><summary>${q}</summary><p>${a}</p></details>`)}</div>
</section>`;
}

function contactSection(context: Context) {
  return html`
<section class="cta" id="kontakt" data-paint="stroke" aria-labelledby="h-cta">
  <span id="termin"></span>
  ${picture(context, 'roller', [800, 1670], '(max-width: 760px) 170vw, 100vw', 1670, 940, '')}
  <div class="cta-copy">
    <h2 id="h-cta">Starten Sie jetzt Ihr Projekt.</h2>
    <p>Beschreiben Sie Ihr Vorhaben online – unverbindlich und ohne Registrierung.</p>
    <a class="button button-accent" href="#anfrage">Projekt anfragen ${icon('arrow')}</a>
  </div>
</section>`;
}

function structuredData(context: Context) {
  const c = context.settings.company;
  const business: Record<string, unknown> = { '@type': 'HousePainter', name: c.legalName ?? 'THEMALER' };
  if (c.publicOrigin) business.url = c.publicOrigin;
  if (callNumber(c)) business.telephone = c.phone;
  if (c.street && c.city) business.address = { '@type': 'PostalAddress', streetAddress: c.street, postalCode: c.postalCode, addressLocality: c.city, addressCountry: 'DE' };
  const data = {
    '@context': 'https://schema.org',
    '@graph': [business, {
      '@type': 'FAQPage',
      mainEntity: faqEntries(context).map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    }],
  };
  return raw(`<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`);
}

export function renderHome(context: Context) {
  return layout(context, {
    path: '/',
    title: 'THEMALER – Malerarbeiten online anfragen | Innenanstrich, Fassade, Tapete, Lack',
    description: 'Ihr moderner Malerbetrieb: Innenanstrich, Fassade, Tapezier- und Lackierarbeiten. Projekt in wenigen Schritten unverbindlich anfragen' + (siteVisitPossible(context) ? ', auf Wunsch mit Vor-Ort-Besichtigung.' : '.'),
    scripts: ['/js/wizard.js', '/js/appointment.js', '/js/compare.js'],
    head: structuredData(context),
  }, html`
${hero(context)}
${serviceSection()}
${compareSection(context)}
${referenceSection(context)}
${processSection()}
${qualitySection(context)}
${testimonialSection(context)}
${faqSection(context)}
${contactSection(context)}
${appointmentDialog(context)}`);
}
