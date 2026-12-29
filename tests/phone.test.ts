import { expect, test } from 'vitest';
import { estimateDelay, PHONE } from '../src/domain/estimate.ts';
import { describeArrival } from '../src/domain/status.ts';
import { serviceTimeToMs } from '../src/domain/time.ts';
import type { Departure, Position } from '../src/domain/types.ts';
import { createPhoneLocation } from '../src/sources/phoneLocation.ts';
import type { PhoneSource } from '../src/sources/types.ts';
import { createTracker } from '../src/tracker.ts';

const T0 = serviceTimeToMs('2026-12-29', 23 * 60 + 40);
const min = (n: number) => T0 + n * 60_000;
const lat = (km: number) => 31 + km / 111;
// Stations 20 km and 10 minutes apart; the passenger rides from B to D, arriving after midnight.
const dep: Departure = {
  key: 'k', train: '1', line: '1', fromIndex: 1, toIndex: 3, depMs: min(10), arrMs: min(30),
  stops: ['A', 'B', 'C', 'D'].map((n, i) => ({ station: { id: n, name: n, lat: lat(i * 20), lon: 35 }, arrMs: min(i * 10), depMs: min(i * 10) })),
};
const p = (m: number, km: number, speed = 120): Position => ({ ms: min(m), lat: lat(km), lon: 35, speed });
const arrival = (ps: Position[], now: number) => estimateDelay(dep, ps, min(now), dep.toIndex, PHONE);

test('arrival delay from the phone, across midnight', () => {
  expect(arrival([p(30, 40), p(32, 50)], 32)).toMatchObject({ kind: 'enroute', minutes: 7 });
});
test('a phone that stays in place means the train really stands', () => {
  expect(arrival([p(15, 30, 0), p(25, 30, 0), p(40, 30, 0)], 40)).toMatchObject({ kind: 'enroute', minutes: 25 });
});
test('the phone position expires after a few minutes', () => {
  expect(arrival([p(15, 30)], 17)).toMatchObject({ kind: 'enroute' });
  expect(arrival([p(15, 30)], 21)).toMatchObject({ kind: 'unknown', reason: 'stale' });
});
test('arrival wording', () => {
  expect(describeArrival(dep, arrival([p(32, 50)], 32))).toMatchObject({ tone: 'late', headline: 'איחור של כ־7 דק׳', expectedMs: min(37), updatedMs: min(32) });
  expect(describeArrival(dep, arrival([p(25, 50)], 25))).toMatchObject({ tone: 'ontime', expectedMs: min(30) });
  expect(describeArrival(dep, arrival([p(31, 60)], 31))).toMatchObject({ tone: 'passed' });
  for (const e of [arrival([], 20), arrival([p(15, 30)], 40), arrival([{ ...p(15, 30), lon: 36 }], 15)]) {
    expect(describeArrival(dep, e)).toMatchObject({ tone: 'unknown', expectedMs: null });
  }
});

type Ok = (p: GeolocationPosition) => void; type Bad = (e: GeolocationPositionError) => void;
function fakeGps() {
  const g = { ok: null as Ok | null, bad: null as Bad | null, cleared: [] as number[], next: 1,
    watchPosition(ok: Ok, bad?: Bad | null) { g.ok = ok; g.bad = bad ?? null; return g.next++; },
    clearWatch(id: number) { g.cleared.push(id); } };
  return g;
}
const fix = (speed: number | null, accuracy = 20) => ({ timestamp: 5, coords: { latitude: 31, longitude: 35, speed, accuracy } }) as GeolocationPosition;

test('phone source converts speed, drops rough positions and stops', () => {
  const gps = fakeGps(); const got: Position[] = [];
  const stop = createPhoneLocation(gps).watch(x => got.push(x), () => {});
  gps.ok!(fix(10)); gps.ok!(fix(null)); gps.ok!(fix(10, 3000));
  expect(got).toEqual([{ ms: 5, lat: 31, lon: 35, speed: 36 }, { ms: 5, lat: 31, lon: 35, speed: 0 }]);
  stop();
  expect(gps.cleared).toEqual([1]);
});
test('phone source tells a refusal from a missing signal', () => {
  const gps = fakeGps(); const got: string[] = [];
  createPhoneLocation(gps).watch(() => {}, e => got.push(e));
  gps.bad!({ code: 1 } as GeolocationPositionError); gps.bad!({ code: 3 } as GeolocationPositionError);
  expect(got).toEqual(['denied', 'unavailable']);
});

function fakeSource() {
  const s = { send: (_: Position) => {}, fail: (_: 'denied' | 'unavailable') => {}, running: 0 };
  const source: PhoneSource = { watch(ok, bad) { s.send = ok; s.fail = bad; s.running++; return () => { s.running--; }; } };
  return { s, source };
}
test('nothing is tracked until asked', () => {
  const { s, source } = fakeSource();
  expect(createTracker(source, () => true).state).toEqual({ key: null, positions: [], problem: null });
  expect(s.running).toBe(0);
});
test('stopping ends the watch and forgets the positions', () => {
  const { s, source } = fakeSource(); const t = createTracker(source, () => true);
  t.start('k'); s.send(p(1, 1));
  expect(t.state.positions).toHaveLength(1);
  t.stop();
  expect(s.running).toBe(0);
  expect(t.state).toEqual({ key: null, positions: [], problem: null });
});
test('stops by itself when the ride is over', () => {
  const { s, source } = fakeSource(); let riding = true; const t = createTracker(source, () => riding);
  t.start('k'); riding = false; t.check();
  expect([s.running, t.state.key]).toEqual([0, null]);
});
test('a refusal stops the watch and is reported; a missing signal keeps trying', () => {
  const { s, source } = fakeSource(); const t = createTracker(source, () => true);
  t.start('k'); s.fail('unavailable');
  expect([s.running, t.state.key, t.state.problem]).toEqual([1, 'k', 'unavailable']);
  s.send(p(1, 1));
  expect(t.state.problem).toBeNull();
  s.fail('denied');
  expect([s.running, t.state.key, t.state.problem]).toEqual([0, null, 'denied']);
});
test('keeps one position per ten seconds, and one watch after resuming', () => {
  const { s, source } = fakeSource(); const t = createTracker(source, () => true);
  t.start('k'); for (let i = 0; i < 30; i++) s.send({ ...p(0, 1), ms: i * 1000 });
  expect(t.state.positions).toHaveLength(3);
  t.resume();
  expect(s.running).toBe(1);
  expect(t.state.positions).toHaveLength(3);
});
