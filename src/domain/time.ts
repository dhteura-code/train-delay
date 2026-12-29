const MINUTE = 60_000;
const DAY = 86_400_000;

const wallClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function parts(ms: number): Record<string, string> {
  return Object.fromEntries(wallClock.formatToParts(ms).map(p => [p.type, p.value]));
}

function israelOffset(ms: number): number {
  const p = parts(ms);
  const asUtc = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

function localToMs(date: string, minutes: number): number {
  const guess = Date.parse(`${date}T00:00:00Z`) + minutes * MINUTE;
  const first = guess - israelOffset(guess);
  return guess - israelOffset(first);
}

/** GTFS counts from "noon minus 12 hours", which keeps times right on clock-change days and past 24:00. */
export function serviceTimeToMs(date: string, minutes: number): number {
  return localToMs(date, 720) + (minutes - 720) * MINUTE;
}

export function formatClock(ms: number): string {
  const p = parts(ms);
  return `${p.hour}:${p.minute}`;
}

export function dateOf(ms: number): string {
  const p = parts(ms);
  return `${p.year}-${p.month}-${p.day}`;
}

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

/** 0 = Sunday. */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Turns a typed clock time into the moment closest to `referenceMs`, so corrections work across midnight. */
export function resolveClock(hhmm: string, referenceMs: number): number {
  const [h, m] = hhmm.split(':').map(Number);
  const base = dateOf(referenceMs);
  return [-1, 0, 1]
    .map(n => localToMs(addDays(base, n), h! * 60 + m!))
    .reduce((a, b) => (Math.abs(b - referenceMs) < Math.abs(a - referenceMs) ? b : a));
}
