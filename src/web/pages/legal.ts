/** Legal pages. Drafts until a lawyer approves them; missing company data is shown, never invented. */
import { html, raw, type Raw } from '../html.ts';
import { layout, type Context } from './layout.ts';

function helpers(context: Context) {
  const value = (v: string | null): Raw | string => v ?? raw('<span class="placeholder">[Angabe fehlt]</span>');
  const draft = context.settings.company.legalTextsApproved
    ? ''
    : raw('<p class="notice"><strong>Entwurf.</strong> Noch nicht anwaltlich geprüft und nicht zur Veröffentlichung freigegeben.</p>');
  return { value, draft };
}

const page = (context: Context, path: string, title: string, topic: string, body: Raw) =>
  layout(context, { path, title: `${title} – THEMALER`, description: `${title} von THEMALER: ${topic}` }, html`<article class="legal">${body}</article>`);

const address = (context: Context) => {
  const c = context.settings.company;
  const { value } = helpers(context);
  return html`<p>${value(c.legalName)}${c.legalForm ? ` (${c.legalForm})` : ''}<br>${value(c.street)}<br>${value(c.postalCode)} ${value(c.city)}</p>`;
};

export function renderImprint(context: Context) {
  const c = context.settings.company;
  const { value, draft } = helpers(context);
  return page(context, '/impressum', 'Impressum', 'Anbieter, Vertretung, Anschrift und Kontakt.', html`
<h1>Impressum</h1>${draft}
<h2>Angaben gemäß § 5 DDG</h2>${address(context)}
<p>Vertreten durch: ${value(c.representative)}</p>
<h2>Kontakt</h2><p>Telefon: ${value(c.phone)}<br>E-Mail: ${value(c.email)}</p>
${c.registerCourt || c.registerNumber ? html`<h2>Registereintrag</h2><p>${value(c.registerCourt)}, ${value(c.registerNumber)}</p>` : ''}
${c.vatId ? html`<h2>Umsatzsteuer-ID</h2><p>${c.vatId}</p>` : ''}
<h2>Berufsrechtliche Angaben</h2>
<p>Berufsbezeichnung: ${value(c.professionalTitle)} (verliehen in Deutschland)<br>
Zuständige Handwerkskammer: ${value(c.chamberOfCrafts)}<br>
${c.craftsRegisterNumber ? html`Betriebsnummer Handwerksrolle: ${c.craftsRegisterNumber}<br>` : ''}
Berufsrechtliche Regelung: Handwerksordnung (HwO), abrufbar unter www.gesetze-im-internet.de/hwo</p>
${c.liabilityInsurance ? html`<h2>Berufshaftpflichtversicherung</h2><p>${c.liabilityInsurance}</p>` : ''}
<h2>Verbraucherstreitbeilegung</h2><p>${value(c.disputeResolutionStatement)}</p>`);
}

export function renderPrivacy(context: Context) {
  const c = context.settings.company;
  const { value, draft } = helpers(context);
  return page(context, '/datenschutz', 'Datenschutzhinweise', 'welche Daten wir bei Projekt- und Terminanfragen verarbeiten, wozu und wie lange.', html`
<h1>Datenschutzhinweise</h1>${draft}
<h2>Verantwortlicher</h2>${address(context)}<p>E-Mail: ${value(c.email)}</p>
<h2>Aufruf der Website</h2>
<p>Beim Aufruf verarbeitet der Server technisch notwendige Verbindungsdaten (insbesondere die IP-Adresse), um die Seiten auszuliefern und Missbrauch abzuwehren (Art. 6 Abs. 1 lit. f DSGVO). Die Anwendung hält dafür nur eine gesalzene Prüfsumme der IP-Adresse im Arbeitsspeicher und schreibt sie nicht auf Datenträger. Hosting und Server-Protokolle: ${value(c.privacy.hosting)}</p>
<h2>Anfragen über das Formular</h2>
<p>Wir verarbeiten die von Ihnen angegebenen Projekt-, Orts- und Kontaktdaten sowie hochgeladene Dateien, um Ihre Anfrage zu bearbeiten und ein Angebot vorzubereiten (Art. 6 Abs. 1 lit. b DSGVO), bei geschäftlichen Ansprechpersonen auf Grundlage unseres berechtigten Interesses (lit. f). Pflichtfelder sind für die Bearbeitung erforderlich; alle anderen Angaben sind freiwillig.</p>
<p>Aus Fotos im Format JPG, PNG und WebP entfernen wir beim Hochladen Standort- und Kameradaten. Bei HEIC- und PDF-Dateien bleiben enthaltene Metadaten bestehen.</p>
<h2>Terminanfragen</h2>
<p>Wenn Sie einen Wunschtermin anfragen, verarbeiten wir Terminart, Wunschtag, Zeitfenster, Name, E-Mail-Adresse und Telefonnummer, bei einer Vor-Ort-Besichtigung zusätzlich die Postleitzahl des Objekts, um den Termin mit Ihnen abzustimmen (Art. 6 Abs. 1 lit. b DSGVO, bei geschäftlichen Ansprechpersonen lit. f). Fragen Sie den Termin direkt nach dem Absenden einer Projektanfrage mit derselben E-Mail-Adresse an, verknüpfen wir beide Vorgänge. Zum Schutz vor doppelten Einträgen speichern wir eine zufällige Kennung der Übermittlung und eine Prüfsumme Ihrer Angaben. Es wird kein externer Kalenderdienst eingesetzt. Eine Terminanfrage ist keine verbindliche Buchung; der Termin gilt erst, wenn wir ihn bestätigen.</p>
<h2>Speicherdauer</h2>
<ul>
<li>Hochgeladene Dateien ohne abgesendete Anfrage: Löschung nach 24 Stunden.</li>
<li>Anfragen, aus denen kein Auftrag entsteht: Löschung ${c.inquiryRetentionDays} Tage nach dem letzten Bearbeitungsstand.</li>
<li>Terminanfragen und Termine: Löschung ${context.settings.appointments.retentionDays} Tage nach dem Termin bzw. Wunschtag oder der letzten Bearbeitung, je nachdem, was später liegt.</li>
<li>Ein internes Protokoll hält unter einer zufälligen Kennung fest, wann welcher Bearbeitungsschritt stattfand, dazu Merkmale des Vorgangs (privat oder geschäftlich, Terminart, Besichtigungswunsch, Status) und die Kennung der bearbeitenden Person (zum Beispiel ihr Benutzername). Ihr Name, Ihre Kontaktdaten, Wunschtag und Uhrzeit stehen nicht darin. Es bleibt derzeit über die Löschung hinaus bestehen.</li>
<li>Entsteht ein Auftrag, gelten die gesetzlichen Aufbewahrungs- und Gewährleistungsfristen.</li>
</ul>
<h2>Empfänger</h2>
<p>Ihre Daten werden nicht verkauft und nicht zu Werbezwecken weitergegeben. Dienstleister erhalten sie nur im Rahmen einer Auftragsverarbeitung: ${value(c.privacy.processors)}</p>
<p>Bei einer neuen Projekt- oder Terminanfrage kann eine interne Benachrichtigung ausgelöst werden; sie enthält nur die Art des Vorgangs und die Vorgangsnummer. Dieselben Angaben können im technischen Protokoll des Servers stehen. Datensicherungen: ${value(c.privacy.backups)}</p>
<h2>Cookies, Tracking, KI</h2>
<p>Diese Website setzt keine Cookies, verwendet keine Analyse- oder Werbedienste und lädt keine Inhalte von Drittanbietern. Es findet keine automatisierte Entscheidungsfindung und keine KI-gestützte Auswertung Ihrer Angaben statt.</p>
<h2>Ihre Rechte</h2>
<p>Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch (Art. 15–21 DSGVO) sowie auf Beschwerde bei einer Datenschutzaufsichtsbehörde (Art. 77 DSGVO).</p>`);
}

export function renderTerms(context: Context) {
  const { draft } = helpers(context);
  return page(context, '/agb', 'Vertragshinweise', 'wie aus einer unverbindlichen Anfrage ein Auftrag wird.', html`
<h1>Vertragshinweise</h1>${draft}
<p>Allgemeine Geschäftsbedingungen sind derzeit nicht hinterlegt. Es gelten die gesetzlichen Regelungen und die im jeweiligen Angebot getroffenen Vereinbarungen.</p>
<h2>Anfrage, Schätzung, Angebot</h2>
<p>Eine Anfrage über diese Website ist kein Vertragsschluss. Kostenschätzungen sind unverbindlich. Verbindlich ist erst ein ausdrücklich so bezeichnetes Angebot, das angenommen wird.</p>
<h2>VOB</h2>
<p>Die VOB/B gilt nicht automatisch. Sie ist nur Vertragsbestandteil, wenn dies wirksam vereinbart wird. Gegenüber Verbraucherinnen und Verbrauchern gelten die besonderen Schutzvorschriften des BGB.</p>
<h2>Widerrufsrecht</h2>
<p>Wird ein Vertrag mit Verbraucherinnen oder Verbrauchern im Fernabsatz oder außerhalb unserer Geschäftsräume geschlossen, kann ein gesetzliches Widerrufsrecht bestehen. Die Belehrung dazu erhalten Sie mit dem Angebot.</p>`);
}

export function renderNotFound(context: Context) {
  return layout(context, { path: '/404', title: 'Seite nicht gefunden – THEMALER', description: 'Diese Seite gibt es nicht.', noindex: true }, html`
<article class="legal"><h1>Seite nicht gefunden.</h1><p><a href="/">Zur Startseite</a></p></article>`);
}
