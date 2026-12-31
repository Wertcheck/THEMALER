import { join } from 'node:path';
import { systemActor } from './core/identity.ts';
import { appointmentRules, appointmentsActive, configProblems, launchBlockers, loadSettings } from './infra/config.ts';
import { diskFileStore } from './infra/disk-files.ts';
import { createNotifier } from './infra/notifier.ts';
import { openSqliteStore } from './infra/sqlite-store.ts';
import { createAppointmentService } from './modules/appointments/service.ts';
import { createInquiryService } from './modules/inquiries/service.ts';
import { createApp } from './web/server.ts';

const settings = loadSettings();
const blockers = [...configProblems(settings), ...(settings.production ? launchBlockers(settings) : [])];
if (blockers.length > 0) {
  console.error(`Start abgelehnt:\n- ${blockers.join('\n- ')}`);
  process.exit(1);
}

const store = openSqliteStore(join(settings.dataDir, 'themaler.sqlite'));
const notifier = createNotifier(settings.webhookUrl, console.log);
const inquiries = createInquiryService({
  store,
  files: diskFileStore(join(settings.dataDir, 'uploads')),
  notifier,
  pricing: settings.pricing,
  retentionDays: settings.company.inquiryRetentionDays,
  log: console.warn,
});

const appointments = createAppointmentService({
  store, notifier, rules: appointmentRules(settings), active: appointmentsActive(settings), log: console.warn,
});

const purge = async () => {
  for (const service of [inquiries, appointments]) {
    try { await service.purge(systemActor); } catch (error) { console.error('Löschlauf fehlgeschlagen', error); }
  }
};
await purge();
setInterval(purge, 3_600_000).unref();

const server = createApp(settings, { inquiries, appointments });
server.listen(settings.port, settings.host, () => console.log(`THEMALER läuft auf http://${settings.host}:${settings.port}`));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => { store.close(); process.exit(0); });
    server.closeIdleConnections();
  });
}
