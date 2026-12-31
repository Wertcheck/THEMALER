/** Calendar days are plain 'YYYY-MM-DD' strings in Europe/Berlin; instants are UTC ISO strings. */
export const TIME_ZONE = 'Europe/Berlin';

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Local wall clock in Berlin as 'YYYY-MM-DDTHH:MM'. */
export function berlinClock(instant: Date): string {
  const p = Object.fromEntries(parts.formatToParts(instant).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export const berlinDate = (instant: Date) => berlinClock(instant).slice(0, 10);

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** Pure calendar arithmetic, so daylight saving changes cannot skip or repeat a day. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** 1 = Monday … 7 = Sunday */
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/** Berlin wall clock to instant. Null for times that do not exist (spring); the earlier one if ambiguous (autumn). */
export function berlinInstant(date: string, time: string): Date | null {
  if (!isDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const wall = `${date}T${time}`;
  for (const offset of [2, 1]) {
    const candidate = new Date(Date.parse(`${wall}:00Z`) - offset * 3_600_000);
    if (berlinClock(candidate) === wall) return candidate;
  }
  return null;
}

/** Public holidays valid in every German state. Regional ones belong into the configuration. */
export function nationwideHolidays(year: number): Set<string> {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  const easter = `${year}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
  return new Set([
    `${year}-01-01`, addDays(easter, -2), addDays(easter, 1), `${year}-05-01`, addDays(easter, 39), addDays(easter, 50),
    `${year}-10-03`, `${year}-12-25`, `${year}-12-26`,
  ]);
}
