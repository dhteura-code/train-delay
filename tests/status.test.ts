import { expect, test } from 'vitest';
import { chooseDeparture, describeStatus, type LiveState } from '../src/domain/status.ts';
import { serviceTimeToMs } from '../src/domain/time.ts';
import type { Departure } from '../src/domain/types.ts';

const at = (h: number, m: number) => serviceTimeToMs('2026-12-29', h * 60 + m);
const stop = (n: string, h: number, m: number) => ({ station: { id: n, name: n, lat: 0, lon: 0 }, arrMs: at(h, m), depMs: at(h, m) });
const dep = (h: number, m: number): Departure => ({ key: `${h}:${m}`, train: '24', line: '1', fromIndex: 1, toIndex: 2, depMs: at(h, m), arrMs: at(h, m + 35), stops: [stop('באר שבע', h - 1, m + 7), stop('מזכרת', h, m), stop('השלום', h, m + 35)] });
const d = dep(7, 33);
const now = at(7, 20);
const ok = (estimate: Extract<LiveState, { state: 'ok' }>['estimate']): LiveState => ({ state: 'ok', estimate });

test('only a fresh estimate can say on time', () => {
  expect(describeStatus(d, ok({ kind: 'enroute', minutes: 1, asOfMs: at(7, 6), progress: .5, nearStation: 'x' }), null, now)).toMatchObject({ tone: 'ontime', headline: 'בזמן', approximate: true, expectedMs: at(7, 34), updatedMs: at(7, 6) });
});
test('every state without information says so', () => {
  const states: LiveState[] = [
    { state: 'loading' }, { state: 'error' }, { state: 'off' },
    ok({ kind: 'unknown', reason: 'no-data', asOfMs: null }), ok({ kind: 'unknown', reason: 'stale', asOfMs: at(6, 40) }), ok({ kind: 'waiting', asOfMs: at(6, 39) }),
    ok({ kind: 'unknown', reason: 'stuck', asOfMs: at(7, 6), sinceMs: at(6, 50), nearStation: 'באר שבע' }),
  ];
  for (const s of states) {
    const r = describeStatus(d, s, null, now);
    expect(r.tone).toBe('unknown');
    expect(r.expectedMs).toBeNull();
    expect(r.headline).not.toContain('בזמן');
  }
});
test('late from 3 minutes, with the number', () => {
  expect(describeStatus(d, ok({ kind: 'enroute', minutes: 12, asOfMs: at(7, 6), progress: .5, nearStation: 'x' }), null, now)).toMatchObject({ tone: 'late', headline: 'מאחרת בכ־12 דק׳', expectedMs: at(7, 45) });
});
test('an early train is still expected at its planned time', () => {
  expect(describeStatus(d, ok({ kind: 'enroute', minutes: -4, asOfMs: at(7, 6), progress: .5, nearStation: 'x' }), null, now)).toMatchObject({ tone: 'ontime', expectedMs: at(7, 33) });
});
test('already passed', () => {
  expect(describeStatus(d, ok({ kind: 'passed', minutes: 8, asOfMs: at(7, 50), progress: 1.5 }), null, at(8, 0))).toMatchObject({ tone: 'passed', headline: 'כבר עברה', expectedMs: at(7, 41) });
});
test('a time typed by the passenger wins and names its source', () => {
  const r = describeStatus(d, { state: 'error' }, { expectedMs: at(7, 45), enteredMs: at(7, 19) }, now);
  expect(r).toMatchObject({ tone: 'late', headline: 'מאחרת ב־12 דק׳', approximate: false, expectedMs: at(7, 45), updatedMs: at(7, 19) });
  expect(r.source).toContain('הזנה ידנית');
});
test('chooses the fixed train, and keeps it for a while after its planned time', () => {
  const list = [dep(7, 3), d, dep(8, 3)];
  expect(chooseDeparture(list, '07:33', at(6, 0))).toEqual({ departure: d, fixedMissing: false });
  expect(chooseDeparture(list, '07:33', at(8, 0))?.departure).toBe(d);
});
test('without a fixed time, or when it is not in the schedule, chooses the next train', () => {
  const list = [dep(7, 3), d, dep(8, 3)];
  expect(chooseDeparture(list, null, at(7, 10))).toEqual({ departure: d, fixedMissing: false });
  expect(chooseDeparture(list, '07:20', at(7, 10))).toEqual({ departure: d, fixedMissing: true });
  expect(chooseDeparture([], null, now)).toBeNull();
});
