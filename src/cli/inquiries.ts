/** Operator access until THE MALER OS exists (also used for data subject access and erasure requests). */
import { userInfo } from 'node:os';
import { join } from 'node:path';
import type { InquiryStatus } from '../core/domain.ts';
import { appointmentRules, loadSettings } from '../infra/config.ts';
import { diskFileStore } from '../infra/disk-files.ts';
import { openSqliteStore } from '../infra/sqlite-store.ts';
import { createAppointmentService } from '../modules/appointments/service.ts';
import { createInquiryService } from '../modules/inquiries/service.ts';

const settings = loadSettings();
const store = openSqliteStore(join(settings.dataDir, 'themaler.sqlite'));
const notifier = { inquiryReceived: async () => {}, appointmentRequested: async () => {} };
const service = createInquiryService({
  store,
  files: diskFileStore(join(settings.dataDir, 'uploads')),
  notifier,
  pricing: settings.pricing,
  retentionDays: settings.company.inquiryRetentionDays,
  log: console.warn,
});
const appointments = createAppointmentService({ store, notifier, rules: appointmentRules(settings), active: false });
const operator = { id: `cli:${userInfo().username}`, role: 'operator' as const };
const [command, reference, value] = process.argv.slice(2);
const statuses = ['new', 'in_review', 'converted', 'closed'];

if (command === 'list') {
  console.table(service.list(operator).map((i) => ({ reference: i.reference, status: i.status, created: i.createdAt, services: i.project.services.join(', ') })));
} else if (command === 'show' && reference) {
  const result = service.get(operator, reference);
  console.log(JSON.stringify({ ...result, uploadDirectory: join(settings.dataDir, 'uploads') }, null, 2));
} else if (command === 'find' && reference) {
  const found = [...service.findByEmail(operator, reference), ...appointments.findByEmail(operator, reference)];
  console.table(found.map((x) => ({ reference: x.reference, status: x.status, created: x.createdAt })));
} else if (command === 'status' && reference && value && statuses.includes(value)) {
  service.setStatus(operator, reference, value as InquiryStatus);
  console.log('Status gespeichert.');
} else if (command === 'delete' && reference) {
  await service.delete(operator, reference);
  console.log('Anfrage samt Kontakt, Dateien und verknüpften Terminen gelöscht. Weitere Vorgänge derselben Person: npm run inquiries -- find <E-Mail>');
} else if (command === 'purge') {
  console.log(await service.purge(operator));
} else {
  console.log(`Verwendung: npm run inquiries -- list | show <Nr> | find <E-Mail> | status <Nr> <${statuses.join('|')}> | delete <Nr> | purge`);
  process.exitCode = 1;
}
store.close();
