/** Operator access to appointment requests until THE MALER OS exists. */
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { berlinClock } from '../core/time.ts';
import { appointmentRules, appointmentsActive, loadSettings } from '../infra/config.ts';
import { openSqliteStore } from '../infra/sqlite-store.ts';
import { createAppointmentService } from '../modules/appointments/service.ts';

const settings = loadSettings();
const store = openSqliteStore(join(settings.dataDir, 'themaler.sqlite'));
const service = createAppointmentService({
  store, rules: appointmentRules(settings), active: appointmentsActive(settings), log: console.warn,
  notifier: { inquiryReceived: async () => {}, appointmentRequested: async () => {} },
});
const operator = { id: `cli:${userInfo().username}`, role: 'operator' as const };
const [command, reference, date, time, minutes] = process.argv.slice(2);

try {
  if (command === 'list') {
    console.table(service.list(operator).map((a) => ({
      reference: a.reference, type: a.type, status: a.status, wish: `${a.requestedDate} ${a.requestedWindow}`,
      confirmed: a.startsAt ? berlinClock(new Date(a.startsAt)).replace('T', ' ') : '',
    })));
  } else if (command === 'show' && reference) {
    console.log(JSON.stringify(service.get(operator, reference), null, 2));
  } else if (command === 'confirm' && reference && date && time && minutes) {
    service.confirm(operator, reference, date, time, Number(minutes));
    console.log('Termin bestätigt und Zeit belegt. Bitte informieren Sie die Kundin oder den Kunden; das System verschickt keine Nachricht.');
  } else if ((command === 'decline' || command === 'cancel') && reference) {
    service.close(operator, reference, command === 'decline' ? 'declined' : 'cancelled');
    console.log('Status gespeichert.');
  } else if (command === 'delete' && reference) {
    service.delete(operator, reference);
    console.log('Termin samt Kontakt gelöscht. Weitere Vorgänge derselben Person: npm run inquiries -- find <E-Mail>');
  } else if (command === 'purge') {
    console.log(service.purge(operator));
  } else {
    console.log('Verwendung: npm run appointments -- list | show <Nr> | confirm <Nr> <JJJJ-MM-TT> <HH:MM> <Minuten> | decline <Nr> | cancel <Nr> | delete <Nr> | purge');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
store.close();
