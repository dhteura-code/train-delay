import { delayMinutes } from './delay.ts';
import type { Estimate } from './estimate.ts';
import { formatClock } from './time.ts';
import type { Departure } from './types.ts';

/** Below this the estimate cannot be told apart from an on-time train. */
const SHOWN_AS_LATE_FROM = 3;
const KEEP_FIXED_TRAIN_MS = 45 * 60_000;
const DAY_MS = 86_400_000;

export type LiveState = { state: 'loading' } | { state: 'error' } | { state: 'off' } | { state: 'ok'; estimate: Estimate };

export interface Status {
  tone: 'ontime' | 'late' | 'passed' | 'unknown';
  headline: string;
  detail: string;
  approximate: boolean;
  expectedMs: number | null;
  source: string | null;
  updatedMs: number | null;
}

const LIVE = 'הערכה לפי מיקום הרכבת, הסדנא לידע ציבורי';
const PHONE_SOURCE = 'הערכה לפי המיקום של הטלפון הזה';

function unknown(detail: string, updatedMs: number | null = null): Status {
  return { tone: 'unknown', headline: 'אין מידע', detail, approximate: false, expectedMs: null, source: null, updatedMs };
}

export function describeStatus(dep: Departure, live: LiveState, manual: { expectedMs: number; enteredMs: number } | null, nowMs: number): Status {
  const at = dep.stops[dep.fromIndex]!.station.name;
  const estimate = live.state === 'ok' ? live.estimate : null;

  if (estimate?.kind === 'passed') {
    const late = Math.max(0, estimate.minutes);
    const passedMs = dep.depMs + late * 60_000;
    return {
      tone: 'passed', headline: 'כבר עברה', approximate: true, expectedMs: passedMs, source: LIVE, updatedMs: estimate.asOfMs,
      detail: late >= SHOWN_AS_LATE_FROM ? `יצאה מ${at} בסביבות ${formatClock(passedMs)}, באיחור של כ־${late} דק׳.` : `יצאה מ${at} בערך בזמן.`,
    };
  }

  if (manual) {
    const late = delayMinutes(dep.depMs, manual.expectedMs);
    return {
      tone: late > 0 ? 'late' : 'ontime', headline: late > 0 ? `מאחרת ב־${late} דק׳` : 'בזמן', approximate: false,
      detail: 'לפי השעה שהוקלדה מהשלט.', expectedMs: manual.expectedMs, source: 'הזנה ידנית', updatedMs: manual.enteredMs,
    };
  }

  if (live.state === 'loading') return unknown('בודקים איפה הרכבת…');
  if (live.state === 'error') return unknown('השירות החי לא ענה. ננסה שוב בעוד דקה.');
  if (live.state === 'off') return unknown('המידע החי כבוי. אפשר להפעיל אותו בהגדרות.');

  const first = dep.stops[0]!;
  switch (estimate!.kind) {
    case 'waiting':
      return unknown(`הרכבת עוד לא יצאה מ${first.station.name}. יציאה מתוכננת ב־${formatClock(first.depMs)}.`, estimate!.asOfMs);
    case 'unknown':
      if (estimate!.reason === 'stale') return unknown(`הרכבת נקלטה לאחרונה ב־${formatClock(estimate!.asOfMs!)}, וזה ישן מדי להערכה.`, estimate!.asOfMs);
      if (estimate!.reason === 'stuck') return unknown(`האות של הרכבת לא זז מאזור ${estimate!.nearStation} מאז ${formatClock(estimate!.sinceMs)}. ייתכן שהיא עומדת וייתכן שהאות נתקע.`, estimate!.asOfMs);
      return unknown(nowMs < first.depMs + 15 * 60_000
        ? `מידע יתחיל להגיע כרבע שעה אחרי היציאה מ${first.station.name}, ב־${formatClock(first.depMs)}.`
        : 'הרכבת הזו לא נקלטת במידע החי, ולכן אי אפשר לדעת אם היא בזמן. כדאי לבדוק בשלט.');
  }
  const minutes = Math.max(0, (estimate as Extract<Estimate, { kind: 'enroute' }>).minutes);
  const late = minutes >= SHOWN_AS_LATE_FROM;
  return {
    tone: late ? 'late' : 'ontime', headline: late ? `מאחרת בכ־${minutes} דק׳` : 'בזמן', approximate: true,
    detail: late ? '' : 'משוער. ייתכן איחור של דקה או שתיים.',
    expectedMs: dep.depMs + minutes * 60_000, source: LIVE, updatedMs: estimate!.asOfMs,
  };
}

/** For a passenger on the train who shares the phone's location with the app. */
export function describeArrival(dep: Departure, estimate: Estimate): Status {
  const to = dep.stops[dep.toIndex]!.station.name;
  if (estimate.kind === 'passed') {
    return { tone: 'passed', headline: 'הגענו', detail: `הרכבת ב${to}. לחיצה על "הגעתי" תשמור את השעה ותפסיק את המיקום.`, approximate: true, expectedMs: null, source: PHONE_SOURCE, updatedMs: estimate.asOfMs };
  }
  if (estimate.kind === 'enroute') {
    const minutes = Math.max(0, estimate.minutes);
    const late = minutes >= SHOWN_AS_LATE_FROM;
    return {
      tone: late ? 'late' : 'ontime', headline: late ? `איחור של כ־${minutes} דק׳` : 'בזמן', detail: `עכשיו ליד ${estimate.nearStation}.`,
      approximate: true, expectedMs: dep.arrMs + minutes * 60_000, source: PHONE_SOURCE, updatedMs: estimate.asOfMs,
    };
  }
  if (estimate.kind === 'waiting') return unknown('הרכבת עוד לא יצאה מהתחנה הראשונה.', estimate.asOfMs);
  return unknown(estimate.reason === 'stale' ? 'אין מיקום חדש מהטלפון. ננסה שוב.' : 'המיקום של הטלפון רחוק מהקו של הרכבת הזו.', estimate.asOfMs);
}

/** `departures` must be sorted. The fixed train stays selected a while after its time, since it may be late. */
export function chooseDeparture(departures: Departure[], time: string | null, nowMs: number): { departure: Departure; fixedMissing: boolean } | null {
  const fixed = time && departures.find(d => formatClock(d.depMs) === time && d.depMs >= nowMs - KEEP_FIXED_TRAIN_MS && d.depMs < nowMs + DAY_MS);
  if (fixed) return { departure: fixed, fixedMissing: false };
  const next = departures.find(d => d.depMs >= nowMs);
  return next ? { departure: next, fixedMissing: time !== null } : null;
}
