import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ServiceError, ValidationError } from '../../src/core/errors.ts';
import { publicVisitor, systemActor } from '../../src/core/identity.ts';
import { addDays, berlinClock, berlinDate, berlinInstant, isDate, nationwideHolidays, weekday } from '../../src/core/time.ts';
import { appointmentRules, appointmentsActive, callNumber, configProblems, launchBlockers, loadSettings } from '../../src/infra/config.ts';
import { ruleProblems, selectableDays } from '../../src/modules/appointments/availability.ts';
import { telHref } from '../../src/web/pages/layout.ts';
import { operator, setup, testRules, validInquiry } from '../helpers.ts';

// Monday, 2 March 2026, 10:00 in Berlin
const monday = new Date('2026-03-02T09:00:00Z');
let counter = 0;
const key = () => `key-${String(++counter).padStart(20, '0')}`;
const wish = (change: Record<string, unknown> = {}) => ({
  type: 'site_visit', date: '2026-03-04', window: 'morning', name: 'Test Person', email: 'test@example.org',
  phone: '030 1234567', postalCode: '10115', requestKey: key(), ...change,
});
const fields = (work: () => unknown) => {
  try { work(); } catch (e) { assert.ok(e instanceof ValidationError, String(e)); return Object.keys(e.fields).sort(); }
  assert.fail('expected a validation error');
};
const code = (expected: string) => (e: unknown) => e instanceof ServiceError && e.code === expected;

test('Berlin time: midnight, summer and winter, daylight saving changes', () => {
  assert.equal(berlinDate(new Date('2026-06-30T22:30:00Z')), '2026-07-01');
  assert.equal(berlinDate(new Date('2026-12-31T22:59:00Z')), '2026-12-31');
  assert.equal(berlinInstant('2026-03-28', '09:00')!.toISOString(), '2026-03-28T08:00:00.000Z');
  assert.equal(berlinInstant('2026-03-30', '09:00')!.toISOString(), '2026-03-30T07:00:00.000Z');
  assert.equal(berlinInstant('2026-03-29', '02:30'), null, 'this hour does not exist');
  assert.equal(berlinInstant('2026-10-25', '02:30')!.toISOString(), '2026-10-25T00:30:00.000Z', 'the first of two');
  assert.equal(berlinClock(berlinInstant('2026-10-26', '09:00')!), '2026-10-26T09:00');
  assert.equal(addDays('2026-03-28', 2), '2026-03-30');
  assert.equal(addDays('2026-10-24', 2), '2026-10-26');
  assert.equal(weekday('2026-03-01'), 7);
  assert.ok(isDate('2028-02-29') && !isDate('2026-02-29') && !isDate('2026-13-01') && !isDate(20260301));
});

test('nationwide holidays', () => {
  const h = nationwideHolidays(2026);
  for (const day of ['2026-01-01', '2026-04-03', '2026-04-06', '2026-05-01', '2026-05-14', '2026-05-25', '2026-10-03', '2026-12-25', '2026-12-26']) assert.ok(h.has(day), day);
  assert.equal(h.size, 9);
  assert.ok(nationwideHolidays(2027).has('2027-03-26'));
});

test('selectable days exclude today, the past, weekends, holidays, closed days and everything beyond the horizon', () => {
  const days = selectableDays({ ...testRules, closedDates: ['2026-03-05'] }, monday).map((d) => d.date);
  assert.equal(days[0], '2026-03-03');
  for (const day of ['2026-03-01', '2026-03-02', '2026-03-05', '2026-03-07', '2026-03-08', '2026-04-03', '2026-04-06', '2026-05-02']) assert.ok(!days.includes(day), day);
  assert.equal(days.at(-1), '2026-04-30');
  // Across the change to summer time no day is lost or doubled.
  assert.ok(days.includes('2026-03-27') && days.includes('2026-03-30'));
  assert.equal(new Set(days).size, days.length);
  // Shortly after midnight in Berlin it is already the next day, although UTC still shows the previous one.
  assert.equal(selectableDays(testRules, new Date('2026-06-30T22:30:00Z'))[0]!.date, '2026-07-02');
  // The turn of the year uses the holidays of both years.
  assert.ok(!selectableDays(testRules, new Date('2026-12-30T10:00:00Z')).some((d) => d.date === '2027-01-01'));
});

test('a request is stored as a wish, never as a booking', (t) => {
  const c = setup({ now: () => monday });
  t.after(c.cleanup);
  const result = c.appointments.request(wish());
  assert.equal(result.status, 'requested');
  const { appointment, contact } = c.appointments.get(operator, result.reference);
  assert.equal(appointment.startsAt, null);
  assert.equal(appointment.postalCode, '10115');
  assert.equal(contact!.customerType, 'unspecified');
  assert.equal(c.appointments.availability().mode, 'request');
});

test('server-side validation', (t) => {
  const c = setup({ now: () => monday });
  t.after(c.cleanup);
  const request = (change: Record<string, unknown>) => () => c.appointments.request(wish(change));
  assert.deepEqual(fields(() => c.appointments.request({ requestKey: key() })), ['date', 'email', 'name', 'phone', 'type', 'window']);
  for (const date of ['2026-03-02', '2026-03-01', '2026-03-07', '2026-04-03', '2027-03-03', '2026-02-30', 'x', null, ['2026-03-04']]) assert.deepEqual(fields(request({ date })), ['date'], String(date));
  assert.deepEqual(fields(request({ window: 'night' })), ['window']);
  assert.deepEqual(fields(request({ type: 'video_call' })), ['type'], 'not enabled');
  assert.deepEqual(fields(request({ postalCode: '' })), ['postalCode']);
  assert.deepEqual(fields(request({ phone: '------' })), ['phone']);
  assert.deepEqual(fields(request({ email: 'a@b' })), ['email']);
  assert.throws(request({ requestKey: 'short' }), code('invalid_key'));
  // A phone consultation does not need a place; one sent anyway is not kept.
  const call = c.appointments.request(wish({ type: 'phone_call' }));
  assert.equal(c.appointments.get(operator, call.reference).appointment.postalCode, null);
  assert.equal(c.appointments.list(operator).length, 1);
});

test('retries do not create a second appointment, even after the day has passed', (t) => {
  let time = monday;
  const c = setup({ now: () => time });
  t.after(c.cleanup);
  const body = wish({ date: '2026-03-03' });
  const first = c.appointments.request(body);
  time = new Date('2026-03-03T09:00:00Z');
  const again = c.appointments.request(body);
  assert.deepEqual([again.reference, again.duplicate], [first.reference, true]);
  assert.throws(() => c.appointments.request({ ...body, name: 'Other' }), code('key_reused'));
  assert.equal(c.appointments.list(operator).length, 1);
});

test('confirming prevents double bookings', (t) => {
  const c = setup({ now: () => monday });
  t.after(c.cleanup);
  const [a, b] = [c.appointments.request(wish()).reference, c.appointments.request(wish()).reference];
  assert.equal(c.appointments.confirm(operator, a, '2026-03-04', '09:00', 60).startsAt, '2026-03-04T08:00:00.000Z');
  for (const [time, minutes] of [['09:00', 60], ['08:30', 45], ['09:15', 15], ['08:00', 180]] as const) {
    assert.throws(() => c.appointments.confirm(operator, b, '2026-03-04', time, minutes), code('double_booking'), time);
  }
  assert.equal(c.appointments.get(operator, b).appointment.status, 'requested');
  c.appointments.confirm(operator, b, '2026-03-04', '10:00', 60); // back to back is fine
  c.appointments.confirm(operator, a, '2026-03-04', '08:30', 60); // moving does not clash with itself
  c.appointments.close(operator, a, 'cancelled');
  c.appointments.confirm(operator, b, '2026-03-04', '08:30', 60); // cancelled time is free again
  assert.throws(() => c.appointments.confirm(operator, a, '2026-03-05', '09:00', 60), code('invalid_transition'));
  assert.throws(() => c.appointments.close(operator, b, 'declined'), code('invalid_transition'));
  assert.throws(() => c.appointments.confirm(operator, b, '2026-03-01', '09:00', 60), code('in_the_past'));
  assert.throws(() => c.appointments.confirm(operator, b, '2026-03-29', '02:30', 60), code('invalid_time'));
  assert.throws(() => c.appointments.confirm(operator, b, '2026-03-30', '09:00', 0), code('invalid_duration'));
});

test('permissions: visitors and AI agents can neither read nor confirm', (t) => {
  const c = setup({ now: () => monday });
  t.after(c.cleanup);
  const { reference } = c.appointments.request(wish());
  for (const actor of [publicVisitor, { id: 'bot', role: 'ai_agent' as const }]) {
    assert.throws(() => c.appointments.list(actor));
    assert.throws(() => c.appointments.get(actor, reference));
    assert.throws(() => c.appointments.confirm(actor, reference, '2026-03-04', '09:00', 60));
    assert.throws(() => c.appointments.delete(actor, reference));
  }
});

test('an inquiry is linked only for the same e-mail; erasing it removes the appointment too', async (t) => {
  const c = setup({ now: () => monday });
  t.after(c.cleanup);
  const inquiryReference = c.service.submit(validInquiry()).reference;
  const own = c.appointments.request(wish({ inquiryReference, email: 'TEST@example.org' })).reference;
  const foreign = c.appointments.request(wish({ inquiryReference, email: 'other@example.org' })).reference;
  assert.ok(c.appointments.get(operator, own).appointment.inquiryId);
  assert.equal(c.appointments.get(operator, foreign).appointment.inquiryId, null);
  await c.service.delete(operator, inquiryReference);
  assert.deepEqual(c.appointments.list(operator).map((a) => a.reference), [foreign]);
  c.appointments.delete(operator, foreign);
});

test('purge counts from the appointment day and keeps upcoming ones; inquiry retention leaves them alone', async (t) => {
  let time = monday;
  const c = setup({ now: () => time, retentionDays: 10, rules: { ...testRules, retentionDays: 30 } });
  t.after(c.cleanup);
  const inquiryReference = c.service.submit(validInquiry()).reference;
  const late = c.appointments.request(wish({ date: '2026-04-30', inquiryReference })).reference;
  const contactId = c.appointments.get(operator, late).appointment.contactId;
  time = new Date('2026-04-20T09:00:00Z');
  await c.service.purge(systemActor);
  assert.equal(c.service.list(operator).length, 0);
  assert.equal(c.appointments.purge(systemActor).appointments, 0);
  assert.equal(c.appointments.get(operator, late).appointment.inquiryId, null);
  time = new Date('2026-06-05T09:00:00Z');
  assert.equal(c.appointments.purge(systemActor).appointments, 1);
  assert.equal(c.store.getContact(contactId), null, 'contact is gone as well');
});

test('a failing notification does not lose the request', async (t) => {
  const c = setup({ now: () => monday, notifier: { inquiryReceived: async () => {}, appointmentRequested: async () => { throw new Error('down'); } } });
  t.after(c.cleanup);
  c.appointments.request(wish());
  await new Promise((r) => setImmediate(r));
  assert.equal(c.appointments.list(operator).length, 1);
});

test('configuration decides about phone, types and activation', (t) => {
  const s = loadSettings({});
  assert.deepEqual(configProblems(s), []);
  for (const wrong of [{ socialLinks: [{ label: 'x', url: 'javascript:alert(1)' }] }, { email: 'a@b.de?bcc=x' }, { publicOrigin: 'http://example.org' }]) {
    assert.equal(configProblems({ ...s, company: { ...s.company, ...wrong } }).length, 1, JSON.stringify(wrong));
  }
  assert.equal(callNumber(s.company), null, 'no number is invented');
  assert.equal(callNumber({ ...s.company, phone: '+49 30 1234567' }), '+49 30 1234567');
  assert.equal(callNumber({ ...s.company, phone: 'folgt' }), null);
  assert.equal(appointmentsActive(s), true);
  assert.equal(appointmentsActive({ ...s, production: true }), false, 'needs the owner’s approval');
  s.company.claims.onSiteConsultation = false;
  assert.deepEqual(appointmentRules(s).enabledTypes, ['phone_call']);
  for (const wrong of [{ weekdays: [0] }, { windows: [] }, { leadDays: 0 }, { closedDates: ['1.5.2026'] }, { retentionDays: 0 }, { enabledTypes: ['x'] }]) {
    assert.equal(ruleProblems({ ...testRules, ...wrong } as typeof testRules, ['site_visit', 'phone_call']).length, 1, JSON.stringify(wrong));
  }
  const off = setup({ active: false });
  t.after(off.cleanup);
  assert.throws(() => off.appointments.availability(), code('appointments_off'));
  assert.throws(() => off.appointments.request(wish()), code('appointments_off'));
});

test('approvals must be real booleans', () => {
  const settings = loadSettings({ NODE_ENV: 'production' });
  settings.appointments.approved = 'false' as never;
  assert.equal(appointmentsActive(settings), false);
  settings.company.legalTextsApproved = 'false' as never;
  assert.equal(configProblems(settings).length, 2);
  assert.ok(launchBlockers(settings).some((b) => b.includes('legalTextsApproved')));
});

test('everything of one person can be found by e-mail, by operators only', (t) => {
  const c = setup({ now: () => monday });
  t.after(c.cleanup);
  c.service.submit(validInquiry());
  c.appointments.request(wish());
  c.appointments.request(wish({ email: 'other@example.org' }));
  assert.equal(c.service.findByEmail(operator, ' TEST@example.org ').length, 1);
  assert.equal(c.appointments.findByEmail(operator, 'test@example.org').length, 1);
  assert.throws(() => c.appointments.findByEmail(publicVisitor, 'test@example.org'));
  assert.throws(() => c.service.findByEmail({ id: 'ai', role: 'ai_agent' }, 'test@example.org'));
});

test('a failed notification whose event cannot be stored does not end the process', async (t) => {
  const c = setup({ now: () => monday, notifier: { inquiryReceived: async () => { throw new Error('x'); }, appointmentRequested: async () => { throw new Error('x'); } } });
  t.after(c.cleanup);
  c.appointments.request(wish());
  c.service.submit(validInquiry());
  c.store.appendEvent = () => { throw new Error('locked'); };
  await new Promise((r) => setTimeout(r, 20)); // an unhandled rejection would fail this test
});

test('telephone links: the bracketed zero is not dialled after a country code', () => {
  assert.equal(telHref('+49 (0)30 000000'), 'tel:+4930000000');
  assert.equal(telHref('0049 (0)30 000000'), 'tel:004930000000');
  assert.equal(telHref('(030) 000 000'), 'tel:030000000');
});
