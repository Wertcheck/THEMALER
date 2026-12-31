/**
 * Which days and time windows may be wished for. This is a rule set, not a diary: nothing here says that
 * somebody is free. THE MALER OS can later put real slots behind the same shape (mode "booking").
 */
import { addDays, berlinDate, isDate, nationwideHolidays, weekday } from '../../core/time.ts';

export interface AppointmentWindow { id: string; label: string; from: string; to: string }

export interface AppointmentRules {
  /** The owner has confirmed days, windows and retention. Without it the feature stays off in production. */
  approved: boolean;
  enabledTypes: string[];
  /** 1 = Monday … 7 = Sunday */
  weekdays: number[];
  windows: AppointmentWindow[];
  leadDays: number;
  horizonDays: number;
  /** Company holidays, regional public holidays, fully booked days. */
  closedDates: string[];
  retentionDays: number;
}

export interface Day { date: string; windows: string[] }

export function selectableDays(rules: AppointmentRules, now: Date): Day[] {
  const today = berlinDate(now);
  const closed = new Set(rules.closedDates);
  for (const year of [Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1]) {
    for (const day of nationwideHolidays(year)) closed.add(day);
  }
  const days: Day[] = [];
  for (let offset = rules.leadDays; offset <= rules.horizonDays; offset++) {
    const date = addDays(today, offset);
    if (rules.weekdays.includes(weekday(date)) && !closed.has(date)) days.push({ date, windows: rules.windows.map((w) => w.id) });
  }
  return days;
}

/** Configuration mistakes should stop the start, not surface as odd calendars. */
export function ruleProblems(rules: AppointmentRules, knownTypes: readonly string[]): string[] {
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  const whole = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
  const problems: string[] = [];
  const check = (ok: boolean, message: string) => { if (!ok) problems.push(`config/appointments.json: ${message}`); };
  check(rules.enabledTypes.every((t) => knownTypes.includes(t)), '"enabledTypes" enthält eine unbekannte Terminart');
  check(rules.weekdays.length > 0 && rules.weekdays.every((d) => whole(d, 1, 7)), '"weekdays" muss Zahlen von 1 (Montag) bis 7 (Sonntag) enthalten');
  check(rules.windows.length > 0 && new Set(rules.windows.map((w) => w.id)).size === rules.windows.length
    && rules.windows.every((w) => w.id && w.label && clock.test(w.from) && clock.test(w.to) && w.from < w.to), '"windows" ist ungültig');
  // At least one day ahead: a window of today may already be over.
  check(whole(rules.leadDays, 1, 365) && whole(rules.horizonDays, 1, 365) && rules.leadDays <= rules.horizonDays, '"leadDays"/"horizonDays" ungültig');
  check(rules.closedDates.every(isDate), '"closedDates" braucht Daten im Format JJJJ-MM-TT');
  check(whole(rules.retentionDays, 1, 3650), '"retentionDays" ungültig');
  return problems;
}
