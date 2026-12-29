import { addDays, dateOf, weekday } from '../domain/time.ts';

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export function dayLabel(date: string, nowMs: number): string {
  const today = dateOf(nowMs);
  if (date === today) return 'היום';
  if (date === addDays(today, 1)) return 'מחר';
  if (date === addDays(today, -1)) return 'אתמול';
  const [y, m, d] = date.split('-').map(Number);
  const near = date > today && date < addDays(today, 7);
  return near ? `יום ${DAYS[weekday(date)]}` : `${d}.${m}${y === Number(today.slice(0, 4)) ? '' : `.${y}`}`;
}
