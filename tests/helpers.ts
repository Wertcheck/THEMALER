import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Notifier } from '../src/core/ports.ts';
import { appointmentRules, appointmentsActive, loadSettings, type Settings } from '../src/infra/config.ts';
import { diskFileStore } from '../src/infra/disk-files.ts';
import { openSqliteStore } from '../src/infra/sqlite-store.ts';
import type { AppointmentRules } from '../src/modules/appointments/availability.ts';
import { createAppointmentService } from '../src/modules/appointments/service.ts';
import type { PricingConfig } from '../src/modules/inquiries/pricing.ts';
import { createInquiryService } from '../src/modules/inquiries/service.ts';
import { createApp } from '../src/web/server.ts';

export const operator = { id: 'test-operator', role: 'operator' as const };

/** Rules for tests only; the real ones live in config/appointments.json. */
export const testRules: AppointmentRules = {
  approved: false, enabledTypes: ['site_visit', 'phone_call'], weekdays: [1, 2, 3, 4, 5],
  windows: [{ id: 'morning', label: 'Vormittag', from: '08:00', to: '12:00' }, { id: 'afternoon', label: 'Nachmittag', from: '12:00', to: '17:00' }],
  leadDays: 1, horizonDays: 60, closedDates: [], retentionDays: 90,
};

export const validInquiry = () => ({
  services: ['interior'], propertyType: 'flat', areaSqm: '84,5', condition: 'worn',
  postalCode: '10115', city: 'Berlin', timeframe: '1-3m',
  customerType: 'private', name: 'Test Person', email: 'test@example.org', preferredChannel: 'email',
});

/** Fictitious figures for tests only; they are not THEMALER prices. */
export const testPricing: PricingConfig = {
  version: 'test-1', validated: true, validatedBy: 'test', validatedAt: '2026-01-01', currency: 'EUR',
  vatRate: 0.19, rangeSpread: 0.1,
  conditionFactors: { good: 1, worn: 1.2, damaged: 1.5 },
  services: { interior: { netPerSqm: 10, netMinimum: 200 } },
};

// Smallest structurally sensible samples, with marker strings that must be stripped.
export const jpegWithGps = () => {
  const segment = (marker: number, payload: Buffer) => {
    const head = Buffer.from([0xff, marker, 0, 0]);
    head.writeUInt16BE(payload.length + 2, 2);
    return Buffer.concat([head, payload]);
  };
  const tiff = Buffer.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
    segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff, Buffer.from('GPS-SECRET')])),
    segment(0xfe, Buffer.from('COMMENT-SECRET')),
    segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9]),
    Buffer.from('TRAILING-SECRET'),
  ]);
};
export const pdf = () => Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n');

export function setup(options: { pricing?: PricingConfig; notifier?: Notifier; now?: () => Date; quota?: number; retentionDays?: number; rules?: AppointmentRules; active?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'themaler-test-'));
  const store = openSqliteStore(':memory:');
  const uploads = join(dir, 'uploads');
  const notifier = options.notifier ?? { inquiryReceived: async () => {}, appointmentRequested: async () => {} };
  const service = createInquiryService({
    store,
    files: diskFileStore(uploads),
    notifier,
    pricing: options.pricing ?? { ...testPricing, validated: false },
    retentionDays: options.retentionDays ?? 180,
    storageQuotaBytes: options.quota,
    now: options.now,
  });
  const appointments = createAppointmentService({ store, notifier, rules: options.rules ?? testRules, active: options.active ?? true, now: options.now });
  return {
    service, appointments, store,
    storedFiles: () => { try { return readdirSync(uploads); } catch { return []; } },
    uploads,
    cleanup: () => { store.close(); rmSync(dir, { recursive: true, force: true }); },
  };
}

export async function startApp(options: Parameters<typeof setup>[0] & { settings?: (s: Settings) => void } = {}) {
  const settings = loadSettings({});
  options.settings?.(settings);
  const context = setup({ ...options, rules: options.rules ?? appointmentRules(settings), active: appointmentsActive(settings) });
  const errors: string[] = [];
  const server = createApp(settings, { inquiries: context.service, appointments: context.appointments }, (m) => errors.push(m));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    ...context, url, errors, settings,
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      context.cleanup();
    },
  };
}
