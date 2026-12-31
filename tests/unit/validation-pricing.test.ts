import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimate } from '../../src/modules/inquiries/pricing.ts';
import { readArea } from '../../src/core/input.ts';
import { ValidationError } from '../../src/core/errors.ts';
import { validateInquiry } from '../../src/modules/inquiries/validation.ts';
import { loadSettings } from '../../src/infra/config.ts';
import { testPricing, validInquiry } from '../helpers.ts';

const errorsOf = (input: unknown) => {
  try { validateInquiry(input); } catch (e) { if (e instanceof ValidationError) return e.fields; throw e; }
  return {};
};
const request = { services: ['interior'], areaSqm: 100, condition: 'worn' };

test('a complete inquiry is normalised into structured data', () => {
  const { project, contact } = validateInquiry(validInquiry());
  assert.equal(project.areaSqm, 84.5);
  assert.deepEqual(project.site, { street: null, postalCode: '10115', city: 'Berlin' });
  assert.equal(contact.company, null);
  assert.equal(project.siteVisitRequested, false);
});

test('an empty or hostile body reports every required field', () => {
  for (const input of [undefined, null, 'x', [], {}]) {
    const fields = errorsOf(input);
    for (const name of ['services', 'propertyType', 'condition', 'postalCode', 'city', 'timeframe', 'name', 'email']) {
      assert.ok(fields[name], `${name} for ${JSON.stringify(input)}`);
    }
  }
});

test('field rules', () => {
  const check = (patch: object, field: string) => assert.ok(errorsOf({ ...validInquiry(), ...patch })[field], field);
  check({ services: ['interior', 'nonsense'] }, 'services');
  check({ postalCode: '1011' }, 'postalCode');
  check({ email: 'a@b' }, 'email');
  check({ email: 'a@b.de\nBcc: x@y.de' }, 'email');
  check({ areaSqm: '-3' }, 'areaSqm');
  check({ areaSqm: 'abc' }, 'areaSqm');
  check({ preferredChannel: 'phone' }, 'phone');
  check({ phone: 'call me' }, 'phone');
  check({ customerType: 'business' }, 'company');
  check({ name: 'x'.repeat(101) }, 'name');
  check({ requirements: 'x'.repeat(2001) }, 'requirements');
});

test('control characters are removed and unknown keys ignored', () => {
  const { contact, project } = validateInquiry({ ...validInquiry(), name: 'A\u0000B\u001b', status: 'converted', isAdmin: true });
  assert.equal(contact.name, 'AB');
  assert.ok(!('isAdmin' in contact) && !('status' in project));
});

test('a site visit request needs no project description', () => {
  const { project } = validateInquiry({ ...validInquiry(), services: [], propertyType: '', condition: '', siteVisit: true });
  assert.deepEqual([project.services, project.propertyType, project.condition], [['other'], 'other', 'unknown']);
  assert.equal(project.siteVisitRequested, true);
});

test('the shipped configuration never yields a price', () => {
  const { pricing } = loadSettings({});
  for (const service of Object.keys(pricing.services)) {
    assert.equal(estimate(pricing, { ...request, services: [service] }), null);
  }
});

test('validated parameters give a gross, non-binding range', () => {
  // 10 € × 100 m² × 1.2 = 1200 net, 1428 gross, ±10 %
  assert.deepEqual(estimate(testPricing, request), { grossMin: 1280, grossMax: 1580, currency: 'EUR', pricingVersion: 'test-1', binding: false });
});

test('minimum order value applies', () => {
  assert.equal(estimate(testPricing, { ...request, areaSqm: 2 })!.grossMin, 210);
});

test('no figure when anything is missing or unapproved', () => {
  const none = (config = testPricing, patch = {}) => assert.equal(estimate(config, { ...request, ...patch }), null);
  none({ ...testPricing, validated: false });
  none({ ...testPricing, validatedBy: null });
  none({ ...testPricing, validatedAt: null });
  none({ ...testPricing, vatRate: 19 });
  none(testPricing, { areaSqm: null });
  none(testPricing, { condition: 'unknown' });
  none(testPricing, { services: ['facade'] });
  none(testPricing, { services: ['interior', 'facade'] });
});

test('areas in German notation keep their thousands', () => {
  for (const [text, value] of [['1.000', 1000], ['1.250,5', 1250.5], ['84,5', 84.5], ['84.5', 84.5], ['12000', 12000], ['100.000', 100000]] as const) {
    assert.equal(validateInquiry({ ...validInquiry(), areaSqm: text }).project.areaSqm, value, text);
  }
  for (const text of ['1.00.0', '0.500', '0x10', '1e5', '1e308', '-5', 'viel']) assert.throws(() => validateInquiry({ ...validInquiry(), areaSqm: text }), text);
  assert.equal(readArea('1e308'), null);
});
