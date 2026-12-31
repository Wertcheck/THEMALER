/** Appointment requests today, a shared diary for THE MALER OS later. Independent of HTTP. */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { appointmentTypes } from '../../core/catalog.ts';
import type { Appointment, Contact } from '../../core/domain.ts';
import { ServiceError, ValidationError, type FieldErrors } from '../../core/errors.ts';
import { assertCan, publicVisitor, type Actor } from '../../core/identity.ts';
import { fieldReader, isObject } from '../../core/input.ts';
import { COMPACT_LATER, type Notifier, type Store } from '../../core/ports.ts';
import { addDays, berlinInstant, TIME_ZONE } from '../../core/time.ts';
import { selectableDays, type AppointmentRules } from './availability.ts';

interface Deps {
  store: Store;
  notifier: Notifier;
  rules: AppointmentRules;
  /** Off while types are disabled or, in production, the rules are not approved. */
  active: boolean;
  log?: (message: string) => void;
  now?: () => Date;
}

const DAY = 86_400_000;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

export function createAppointmentService(deps: Deps) {
  const { store, notifier, rules } = deps;
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? (() => {});
  const types = appointmentTypes.filter((t) => rules.enabledTypes.includes(t.id));

  function event(type: string, id: string, actor: Actor, data: Record<string, string | number | boolean | null> = {}) {
    store.appendEvent({ id: randomUUID(), type, aggregateType: 'appointment', aggregateId: id, actor: actor.id, data, occurredAt: now().toISOString() });
  }

  function requireActive() {
    if (!deps.active || types.length === 0) throw new ServiceError(503, 'appointments_off', 'Terminanfragen sind derzeit nicht möglich.');
  }

  function requireAppointment(reference: string) {
    const appointment = store.findAppointment(reference);
    if (!appointment) throw new ServiceError(404, 'not_found', 'Termin nicht gefunden.');
    return appointment;
  }

  function remove(actor: Actor, appointment: Appointment) {
    store.deleteAppointment(appointment.id);
    event('appointment.deleted', appointment.id, actor);
  }

  return {
    /** mode "request": days and windows can be wished for; nothing is reserved. */
    availability() {
      requireActive();
      return { mode: 'request' as const, timeZone: TIME_ZONE, types, windows: rules.windows, days: selectableDays(rules, now()) };
    },

    request(raw: unknown) {
      assertCan(publicVisitor, 'appointment.create');
      requireActive();
      const body = isObject(raw) ? raw : {};
      const errors: FieldErrors = {};
      const read = fieldReader(body, errors);
      const type = read.oneOf('type', types, 'Bitte wählen Sie die Terminart.') as Appointment['type'];
      const requestedDate = typeof body.date === 'string' ? body.date : '';
      const requestedWindow = read.oneOf('window', rules.windows, 'Bitte wählen Sie ein Zeitfenster.');
      const name = read.text('name', 100, 'Bitte geben Sie Ihren Namen an.') ?? '';
      const email = read.email();
      const phone = read.phone('Bitte geben Sie Ihre Telefonnummer an.');
      const postalCode = type === 'site_visit' ? read.postalCode('Bitte geben Sie die Postleitzahl des Objekts an.') : null;

      // Retries carry the same key. Checked before the calendar so that a retry after midnight still succeeds.
      const key = typeof body.requestKey === 'string' && /^[A-Za-z0-9_-]{22,64}$/.test(body.requestKey) ? body.requestKey : null;
      if (!key) throw new ServiceError(400, 'invalid_key', 'Ungültige Anfrage. Bitte laden Sie die Seite neu.');
      const requestHash = hash(JSON.stringify([key, type, requestedDate, requestedWindow, name, email, phone, postalCode]));
      const requestKeyHash = hash(key);
      const findEarlier = () => {
        const earlier = store.findAppointmentByKey(requestKeyHash);
        if (!earlier) return null;
        if (earlier.requestHash !== requestHash) throw new ServiceError(409, 'key_reused', 'Diese Anfrage wurde bereits mit anderen Angaben gesendet.');
        return { reference: earlier.reference, status: 'requested' as const, duplicate: true };
      };
      const repeated = findEarlier();
      if (repeated) return repeated;

      if (!selectableDays(rules, now()).some((d) => d.date === requestedDate && (!requestedWindow || d.windows.includes(requestedWindow)))) {
        errors.date = 'Dieser Tag ist nicht wählbar. Bitte wählen Sie einen anderen.';
      }
      if (Object.keys(errors).length > 0) throw new ValidationError(errors);

      const createdAt = now().toISOString();
      const contact: Contact = {
        id: randomUUID(), customerType: 'unspecified', name, company: null, email, phone,
        preferredChannel: type === 'phone_call' ? 'phone' : 'email', createdAt,
      };
      // Linking only when the e-mail matches keeps foreign references useless; no hint is given either way.
      const inquiry = typeof body.inquiryReference === 'string' ? store.findInquiry(body.inquiryReference) : null;
      const sameCustomer = inquiry && store.getContact(inquiry.contactId)?.email.toLowerCase() === email.toLowerCase();
      const appointment: Appointment = {
        id: randomUUID(),
        reference: `TT-${createdAt.slice(2, 10).replaceAll('-', '')}-${randomBytes(4).toString('hex').toUpperCase()}`,
        type, status: 'requested', requestedDate, requestedWindow, startsAt: null, endsAt: null, postalCode,
        contactId: contact.id, inquiryId: sameCustomer ? inquiry.id : null, assigneeId: null,
        requestKeyHash, requestHash, createdAt, statusChangedAt: createdAt,
      };
      // Looked up again inside the write lock: another process may have stored the same key meanwhile.
      const raced = store.transaction(() => {
        const other = findEarlier();
        if (other) return other;
        store.insertAppointment(appointment, contact);
        event('appointment.requested', appointment.id, publicVisitor, { type });
        return null;
      });
      if (raced) return raced;
      notifier.appointmentRequested(appointment.reference).catch(() => {
        log(`Benachrichtigung für ${appointment.reference} fehlgeschlagen. Bitte mit "npm run appointments -- list" prüfen.`);
        event('notification.failed', appointment.id, publicVisitor);
      }).catch(() => {
        log('Ereignis konnte nicht gespeichert werden.'); // must never end the process
      });
      return { reference: appointment.reference, status: 'requested' as const, duplicate: false };
    },

    list(actor: Actor) {
      assertCan(actor, 'appointment.read');
      return store.listAppointments();
    },

    /** For access and erasure requests: everything stored under an e-mail address. */
    findByEmail(actor: Actor, email: string) {
      assertCan(actor, 'appointment.read');
      const wanted = email.trim().toLowerCase();
      return store.listAppointments().filter((a) => store.getContact(a.contactId)?.email.toLowerCase() === wanted);
    },

    get(actor: Actor, reference: string) {
      assertCan(actor, 'appointment.read');
      const appointment = requireAppointment(reference);
      return { appointment, contact: store.getContact(appointment.contactId) };
    },

    /**
     * Turns a wish into a fixed appointment, or moves a fixed one. This is where double bookings are
     * prevented: check and write share one write transaction.
     */
    confirm(actor: Actor, reference: string, date: string, time: string, minutes: number) {
      assertCan(actor, 'appointment.update');
      const start = berlinInstant(date, time);
      if (!start) throw new ServiceError(422, 'invalid_time', 'Datum oder Uhrzeit gibt es nicht (Europe/Berlin, JJJJ-MM-TT HH:MM).');
      if (!Number.isInteger(minutes) || minutes < 15 || minutes > 600) throw new ServiceError(422, 'invalid_duration', 'Dauer: 15 bis 600 Minuten.');
      if (start <= now()) throw new ServiceError(422, 'in_the_past', 'Der Termin liegt in der Vergangenheit.');
      const startsAt = start.toISOString();
      const endsAt = new Date(start.getTime() + minutes * 60_000).toISOString();
      store.transaction(() => {
        const appointment = requireAppointment(reference);
        if (appointment.status !== 'requested' && appointment.status !== 'confirmed') {
          throw new ServiceError(409, 'invalid_transition', 'Abgelehnte oder abgesagte Termine lassen sich nicht bestätigen.');
        }
        const clash = store.confirmedBetween(startsAt, endsAt).find((a) => a.id !== appointment.id);
        if (clash) throw new ServiceError(409, 'double_booking', `Zu dieser Zeit ist bereits ${clash.reference} bestätigt.`);
        store.updateAppointment(appointment.id, { status: 'confirmed', startsAt, endsAt, statusChangedAt: now().toISOString() });
        event('appointment.confirmed', appointment.id, actor); // no times: events outlive the appointment
      });
      return { startsAt, endsAt };
    },

    /** Declining a wish or cancelling a fixed appointment frees the time again. */
    close(actor: Actor, reference: string, status: 'declined' | 'cancelled') {
      assertCan(actor, 'appointment.update');
      store.transaction(() => {
        const appointment = requireAppointment(reference);
        const allowed = status === 'declined' ? ['requested'] : ['requested', 'confirmed'];
        if (!allowed.includes(appointment.status)) throw new ServiceError(409, 'invalid_transition', `Aus "${appointment.status}" nicht möglich.`);
        store.updateAppointment(appointment.id, { status, startsAt: appointment.startsAt, endsAt: appointment.endsAt, statusChangedAt: now().toISOString() });
        event(`appointment.${status}`, appointment.id, actor);
      });
    },

    delete(actor: Actor, reference: string) {
      assertCan(actor, 'appointment.delete');
      store.transaction(() => remove(actor, requireAppointment(reference)));
      if (!store.compact()) log(COMPACT_LATER);
    },

    /** Deletes appointments once the period has passed since the appointment day and the last change. */
    purge(actor: Actor) {
      assertCan(actor, 'data.purge');
      if (!(rules.retentionDays >= 1)) throw new Error('retentionDays muss mindestens 1 sein; Löschlauf abgebrochen.');
      const limit = now().getTime() - rules.retentionDays * DAY;
      let appointments = 0;
      for (const a of store.listAppointments()) {
        const last = Math.max(Date.parse(a.statusChangedAt), Date.parse(`${addDays(a.requestedDate, 1)}T00:00:00Z`), a.endsAt ? Date.parse(a.endsAt) : 0);
        if (last < limit) {
          store.transaction(() => remove(actor, a));
          appointments++;
        }
      }
      if (!store.compact()) log(COMPACT_LATER);
      return { appointments };
    },

  };
}

export type AppointmentService = ReturnType<typeof createAppointmentService>;
