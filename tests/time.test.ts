import { expect, test } from 'vitest';
import { addDays, dateOf, formatClock, resolveClock, serviceTimeToMs, weekday } from '../src/domain/time.ts';

const utc = (s: string) => Date.parse(s);

test('winter time in Israel is UTC+2', () => {
  expect(serviceTimeToMs('2026-12-29', 7 * 60 + 33)).toBe(utc('2026-12-29T05:33:00Z'));
});
test('summer time in Israel is UTC+3', () => {
  expect(serviceTimeToMs('2026-07-01', 7 * 60 + 33)).toBe(utc('2026-07-01T04:33:00Z'));
});
test('a schedule time after 24:00 belongs to the next calendar day', () => {
  expect(serviceTimeToMs('2026-12-29', 24 * 60 + 8)).toBe(utc('2026-12-29T22:08:00Z'));
  expect(dateOf(serviceTimeToMs('2026-12-29', 24 * 60 + 8))).toBe('2026-12-30');
});
test('morning trains keep their wall-clock time on both clock-change days', () => {
  // Israel 2026: clocks go forward Fri 27 March 02:00, back Sun 25 October 02:00.
  expect(formatClock(serviceTimeToMs('2026-03-27', 6 * 60))).toBe('06:00');
  expect(formatClock(serviceTimeToMs('2026-10-25', 6 * 60))).toBe('06:00');
});
test('formats Israeli clock time whatever the device time zone', () => {
  expect(formatClock(utc('2026-12-29T22:08:00Z'))).toBe('00:08');
});
test('date helpers', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(weekday('2026-12-27')).toBe(0);
});
test('a corrected time after midnight resolves to the day after the scheduled time', () => {
  const scheduled = utc('2026-12-29T21:55:00Z'); // 23:55
  expect(resolveClock('00:20', scheduled)).toBe(utc('2026-12-29T22:20:00Z'));
});
test('a corrected time before midnight resolves back to the previous day', () => {
  const scheduled = utc('2026-12-29T22:08:00Z'); // 00:08 on the 30th
  expect(resolveClock('23:58', scheduled)).toBe(utc('2026-12-29T21:58:00Z'));
});
