/** Direct ways to reach the business: call and appointment request. Rendered only when configured. */
import { appointmentTypes } from '../../core/catalog.ts';
import { appointmentRules, appointmentsActive, callNumber } from '../../infra/config.ts';
import { html, raw, type Raw } from '../html.ts';
import { icon, telHref, type Context } from './layout.ts';

/** Text links for the wizard; the menu bar has icons. With a mouse the number is shown, because many desktops cannot dial. */
export function callAction(context: Context): Raw | '' {
  const number = callNumber(context.settings.company);
  return number ? html`<a class="text-action call" href="${telHref(number)}">${icon('phone')}<span>Jetzt anrufen<span class="call-number"> · ${number}</span></span></a>` : '';
}

/** A real link: from other pages, and without JavaScript, it leads to the contact section. */
export function appointmentAction(context: Context): Raw | '' {
  return appointmentsActive(context.settings)
    ? html`<a class="text-action" href="/#termin" data-appointment aria-haspopup="dialog">${icon('calendar')}<span>Termin vereinbaren</span></a>` : '';
}

/** The direct way for people who want a visit instead of describing a project. */
export const siteVisitPossible = (context: Context) =>
  appointmentsActive(context.settings) && appointmentRules(context.settings).enabledTypes.includes('site_visit');

export function siteVisitButton(context: Context): Raw | '' {
  return siteVisitPossible(context)
    ? html`<a class="button button-ghost visit" href="/#termin" data-appointment="site_visit" data-visit aria-haspopup="dialog">${icon('calendar')}Vor-Ort-Termin vereinbaren</a>` : '';
}

const field = (name: string, label: string, attributes: string) => html`
<div class="field">
  <label for="t-${name}">${label}</label>
  <input id="t-${name}" name="${name}" aria-describedby="te-${name}" ${raw(attributes)}>
  <p class="error" id="te-${name}" hidden></p>
</div>`;

export function appointmentDialog(context: Context): Raw | '' {
  if (!appointmentsActive(context.settings)) return '';
  const rules = appointmentRules(context.settings);
  const types = appointmentTypes.filter((t) => rules.enabledTypes.includes(t.id));
  return html`
<dialog class="appointment" id="appointment" aria-labelledby="t-title">
  <div class="appointment-head">
    <div><p class="eyebrow">Unverbindliche Terminanfrage</p><h2 id="t-title" tabindex="-1">Termin vereinbaren</h2></div>
    <button type="button" class="icon-button" data-close aria-label="Schließen">${icon('close')}</button>
  </div>
  <form novalidate>
    <div data-view="when">
      <fieldset class="segmented">
        <legend>Terminart</legend>
        ${types.map((t, i) => html`<label><input type="radio" name="type" value="${t.id}"${i === 0 ? raw(' checked') : ''}><span>${t.label}</span></label>`)}
      </fieldset>
      <p class="error" id="te-type" hidden></p>
      <div class="when">
        <div class="calendar">
          <div class="calendar-head">
            <button type="button" class="icon-button" data-month="-1" aria-label="Vorheriger Monat">${icon('left')}</button>
            <p id="t-month" aria-live="polite"></p>
            <button type="button" class="icon-button" data-month="1" aria-label="Nächster Monat">${icon('right')}</button>
          </div>
          <table role="grid" aria-labelledby="t-month" aria-describedby="te-date">
            <thead><tr>${[['Mo', 'Montag'], ['Di', 'Dienstag'], ['Mi', 'Mittwoch'], ['Do', 'Donnerstag'], ['Fr', 'Freitag'], ['Sa', 'Samstag'], ['So', 'Sonntag']].map(([s, l]) => html`<th scope="col" abbr="${l}">${s}</th>`)}</tr></thead>
            <tbody></tbody>
          </table>
          <p class="notice" id="t-load" role="status" hidden></p>
          <button type="button" class="button button-ghost" data-retry hidden>Erneut laden</button>
          <p class="error" id="te-date" role="alert" hidden></p>
        </div>
        <div class="windows">
          <fieldset class="segmented" id="t-windows" aria-describedby="te-window" hidden><legend></legend></fieldset>
          <p class="hint" id="t-pick">Wählen Sie zuerst einen Tag, dann Ihr Zeitfenster.</p>
          <p class="error" id="te-window" role="alert" hidden></p>
          <p class="hint">Das ist Ihr Wunschtermin, noch keine feste Buchung. Verbindlich wird er erst, wenn wir ihn persönlich bestätigen.</p>
        </div>
      </div>
    </div>
    <div data-view="who" hidden>
      <p class="chosen"><span id="t-chosen"></span> <button type="button" class="link" data-change>Ändern</button></p>
      ${field('name', 'Name', 'autocomplete="name" maxlength="100" required')}
      ${field('email', 'E-Mail', 'type="email" autocomplete="email" maxlength="254" required')}
      <div class="row">
        ${field('phone', 'Telefon', 'type="tel" autocomplete="tel" maxlength="30" required')}
        <div data-place>${field('postalCode', 'PLZ des Objekts', 'inputmode="numeric" autocomplete="postal-code" maxlength="5"')}</div>
      </div>
      <div class="trap" aria-hidden="true"><label>Feld leer lassen<input name="hp_field" tabindex="-1" autocomplete="off"></label></div>
      <p class="hint">Wir verwenden Ihre Angaben nur, um den Termin abzustimmen. <a href="/datenschutz" target="_blank" rel="noopener">Datenschutzhinweise</a></p>
    </div>
    <p class="error form-error" id="t-error" role="alert" hidden></p>
    <div class="actions">
      <button type="button" class="button button-ghost" data-return hidden>Zurück</button>
      <button type="button" class="button button-accent" data-continue>Weiter ${icon('arrow')}</button>
      <button type="submit" class="button button-accent" hidden>Terminanfrage senden</button>
    </div>
  </form>
  <div class="done" data-done hidden>
    <span class="done-mark">${icon('check')}</span>
    <h3 tabindex="-1">Ihre Terminanfrage ist eingegangen.</h3>
    <p><strong id="t-result"></strong></p>
    <p>Der Termin ist <strong>noch nicht bestätigt</strong>. Wir prüfen Ihren Wunsch und melden uns bei Ihnen.</p>
    <p>Ihre Vorgangsnummer: <strong class="reference" id="t-reference"></strong></p>
    <button type="button" class="button button-ghost" data-close>Schließen</button>
  </div>
</dialog>`;
}
