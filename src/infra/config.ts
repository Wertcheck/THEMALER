import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appointmentTypes } from '../core/catalog.ts';
import { isEmail, isPhone } from '../core/input.ts';
import { ruleProblems, type AppointmentRules } from '../modules/appointments/availability.ts';
import type { PricingConfig } from '../modules/inquiries/pricing.ts';

export const rootDir = resolve(fileURLToPath(new URL('../..', import.meta.url)));

export interface Company {
  legalName: string | null; legalForm: string | null; representative: string | null;
  street: string | null; postalCode: string | null; city: string | null;
  phone: string | null; email: string | null; vatId: string | null;
  registerCourt: string | null; registerNumber: string | null;
  chamberOfCrafts: string | null; craftsRegisterNumber: string | null; professionalTitle: string | null;
  disputeResolutionStatement: string | null;
  /** Sentences for the privacy page: hosting and server logs, processors, backups. */
  privacy: { hosting: string | null; processors: string | null; backups: string | null };
  liabilityInsurance: string | null; serviceArea: string | null;
  socialLinks: { label: string; url: string }[];
  claims: { freeEstimate: boolean; onSiteConsultation: boolean; masterBusiness: boolean };
  legalTextsApproved: boolean; publicOrigin: string | null; inquiryRetentionDays: number;
}

export interface Content {
  testimonials: { quote: string; author: string; approvedAt: string; consentReference: string }[];
  references: { image: string; title: string; category: string; kind: 'visualisation' | 'project'; width: number; height: number; widths?: number[] }[];
  beforeAfter: { kind: 'visualisation' | 'project' };
}

export interface Settings {
  production: boolean;
  port: number;
  host: string;
  dataDir: string;
  trustProxy: boolean;
  trustProxyDeclared: boolean;
  webhookUrl: string | undefined;
  company: Company;
  content: Content;
  pricing: PricingConfig;
  appointments: AppointmentRules;
}

const readJson = <T>(name: string): T => JSON.parse(readFileSync(join(rootDir, 'config', name), 'utf8')) as T;

export function loadSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  return {
    production: env.NODE_ENV === 'production',
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '127.0.0.1',
    dataDir: resolve(env.DATA_DIR ?? join(rootDir, 'var')),
    trustProxy: env.TRUST_PROXY === '1',
    trustProxyDeclared: env.TRUST_PROXY === '0' || env.TRUST_PROXY === '1',
    webhookUrl: env.NOTIFY_WEBHOOK_URL,
    company: readJson<Company>('company.json'),
    content: readJson<Content>('content.json'),
    pricing: readJson<PricingConfig>('pricing.json'),
    appointments: readJson<AppointmentRules>('appointments.json'),
  };
}

/** The one place that decides whether visitors can call: a real, dialable number must be configured. */
export const callNumber = (company: Company): string | null => (company.phone && isPhone(company.phone) ? company.phone : null);

/** Site visits are only offered while the owner stands by that claim. */
export function appointmentRules(settings: Settings): AppointmentRules {
  const { appointments, company } = settings;
  return { ...appointments, enabledTypes: appointments.enabledTypes.filter((t) => t !== 'site_visit' || company.claims.onSiteConsultation) };
}

export const appointmentsActive = (settings: Settings) =>
  appointmentRules(settings).enabledTypes.length > 0 && (!settings.production || settings.appointments.approved === true);

/** Mistakes that must stop the start in every environment. */
export function configProblems(settings: Settings): string[] {
  const problems = ruleProblems(settings.appointments, appointmentTypes.map((t) => t.id));
  // "false" in quotes would otherwise count as an approval.
  const switches: [string, unknown][] = [
    ['config/appointments.json: "approved"', settings.appointments.approved],
    ['config/company.json: "legalTextsApproved"', settings.company.legalTextsApproved],
    ...Object.entries(settings.company.claims).map(([key, value]): [string, unknown] => [`config/company.json: "claims.${key}"`, value]),
  ];
  for (const [name, value] of switches) if (typeof value !== 'boolean') problems.push(`${name} muss true oder false sein (ohne Anführungszeichen)`);
  const { socialLinks, publicOrigin, email } = settings.company;
  for (const { label, url } of socialLinks) if (!/^https:\/\/[^\s]+$/.test(url)) problems.push(`config/company.json: "socialLinks" ${label}: nur https-Adressen`);
  if (publicOrigin && !/^https:\/\/[^\s/]+$/.test(publicOrigin)) problems.push('config/company.json: "publicOrigin" muss mit https:// beginnen und ohne Pfad enden');
  if (email && (!isEmail(email) || /[?&%]/.test(email))) problems.push('config/company.json: "email" ist keine gültige Adresse');
  return problems;
}

/** Launch gate: production must not run with missing mandatory information or unapproved legal texts. */
export function launchBlockers(settings: Settings): string[] {
  const c = settings.company;
  const required: (keyof Company)[] = ['legalName', 'representative', 'street', 'postalCode', 'city', 'phone', 'email', 'chamberOfCrafts', 'professionalTitle', 'publicOrigin', 'disputeResolutionStatement'];
  const blockers = required.filter((key) => !c[key]).map((key) => `config/company.json: "${key}" fehlt`);
  for (const [key, text] of Object.entries(c.privacy)) if (!text) blockers.push(`config/company.json: "privacy.${key}" fehlt (Datenschutzhinweise)`);
  if (c.phone && !callNumber(c)) blockers.push('config/company.json: "phone" ist keine wählbare Nummer');
  if (c.legalTextsApproved !== true) blockers.push('config/company.json: Rechtstexte nicht freigegeben ("legalTextsApproved")');
  if (!settings.webhookUrl) blockers.push('NOTIFY_WEBHOOK_URL fehlt: neue Anfragen würden unbemerkt bleiben');
  if (!settings.trustProxyDeclared) blockers.push('TRUST_PROXY muss ausdrücklich auf 0 oder 1 stehen (sonst teilen sich hinter einem Proxy alle ein Rate-Limit)');
  if (!(c.inquiryRetentionDays >= 1)) blockers.push('config/company.json: "inquiryRetentionDays" ungültig');
  return blockers;
}
