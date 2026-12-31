import {
  contactPreferences, customerTypes, propertyTypes, services, surfaceConditions, timeframes,
} from '../../core/catalog.ts';
import type { Contact, ProjectRequest } from '../../core/domain.ts';
import { ValidationError, type FieldErrors } from '../../core/errors.ts';
import { fieldReader, isObject, readArea } from '../../core/input.ts';

export interface InquiryInput {
  project: ProjectRequest;
  contact: Omit<Contact, 'id' | 'createdAt'>;
}

export function validateInquiry(raw: unknown): InquiryInput {
  const errors: FieldErrors = {};
  const body = isObject(raw) ? { ...raw } : {};
  // A request for an on-site visit does not require a project description.
  if (body.siteVisit === true) {
    if (!body.propertyType) body.propertyType = 'other';
    if (!body.condition) body.condition = 'unknown';
    if (!Array.isArray(body.services) || body.services.length === 0) body.services = ['other'];
  }

  const read = fieldReader(body, errors);
  const { text, oneOf } = read;

  const selected = Array.isArray(body.services) ? [...new Set(body.services)] : [];
  if (selected.length === 0 || !selected.every((id) => services.some((s) => s.id === id))) {
    errors.services = 'Bitte wählen Sie mindestens eine Leistung.';
  }

  let areaSqm: number | null = null;
  if (body.areaSqm !== undefined && body.areaSqm !== null && body.areaSqm !== '') {
    areaSqm = readArea(body.areaSqm);
    if (areaSqm === null) errors.areaSqm = 'Bitte eine Fläche zwischen 1 und 100.000 m² angeben.';
  }

  const propertyType = oneOf('propertyType', propertyTypes, 'Bitte wählen Sie die Art des Objekts.');
  const condition = oneOf('condition', surfaceConditions, 'Bitte wählen Sie den Zustand.');
  const rooms = text('rooms', 200);
  const dimensions = text('dimensions', 200);
  const finish = text('finish', 500);
  const requirements = text('requirements', 2000);

  const postalCode = read.postalCode('Bitte geben Sie die Postleitzahl an.');
  const city = text('city', 100, 'Bitte geben Sie den Ort an.') ?? '';
  const street = text('street', 150);
  const timeframe = oneOf('timeframe', timeframes, 'Bitte wählen Sie einen Zeitraum.');

  const customerType = oneOf('customerType', customerTypes, 'Bitte wählen Sie privat oder geschäftlich.');
  const name = text('name', 100, 'Bitte geben Sie Ihren Namen an.') ?? '';
  const company = customerType === 'business'
    ? text('company', 150, 'Bitte geben Sie die Firma an.') : null;
  const email = read.email();
  const preferredChannel = oneOf('preferredChannel', contactPreferences, 'Bitte wählen Sie einen Kontaktweg.');
  const phone = read.phone(preferredChannel === 'phone' ? 'Für einen Rückruf brauchen wir Ihre Telefonnummer.' : undefined);

  if (Object.keys(errors).length > 0) throw new ValidationError(errors);

  return {
    project: {
      services: services.map((s) => s.id).filter((id) => selected.includes(id)),
      propertyType, rooms, areaSqm, dimensions, condition, finish, requirements,
      site: { street, postalCode, city },
      timeframe,
      siteVisitRequested: body.siteVisit === true,
    },
    contact: {
      customerType: customerType as Contact['customerType'],
      name, company, email, phone,
      preferredChannel: preferredChannel as Contact['preferredChannel'],
    },
  };
}
