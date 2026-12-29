import { expect, test } from 'vitest';
import { delayMinutes, isLate, needsCompensationCheck, rideDelays, summarize } from '../src/domain/delay.ts';
import { resolveClock, serviceTimeToMs } from '../src/domain/time.ts';
import type { Ride, RideEventType } from '../src/domain/types.ts';

const D = '2026-12-29';
const at = (h: number, m: number, s = 0) => serviceTimeToMs(D, h * 60 + m) + s * 1000;
const ride = (dep: number, arr: number, ev: [RideEventType, number][]): Ride => ({
  id: 'r', train: '24', fromId: 'a', fromName: 'א', toId: 'b', toName: 'ב', schedDepMs: dep, schedArrMs: arr,
  events: ev.map(([type, ms], i) => ({ id: String(i), type, ms, corrected: false })),
});

test('counts whole minutes after the schedule', () => {
  expect(delayMinutes(at(8, 8), at(8, 20))).toBe(12);
  expect(delayMinutes(at(8, 8), at(8, 8, 59))).toBe(0);
});
test('early is negative', () => expect(delayMinutes(at(8, 8), at(8, 5))).toBe(-3));

test('departure and arrival delays come from the boarded and arrived presses', () => {
  expect(rideDelays(ride(at(7, 33), at(8, 8), [['boarded', at(7, 40)], ['standing', at(7, 50)], ['arrived', at(8, 21)]])))
    .toEqual({ departure: 7, arrival: 13 });
});
test('a missing press gives no delay instead of zero', () => {
  expect(rideDelays(ride(at(7, 33), at(8, 8), [['boarded', at(7, 33)]]))).toEqual({ departure: 0, arrival: null });
});
test('a ride that crosses midnight', () => {
  // The real 23:33 from Mazkeret Batya, due at HaShalom 00:08.
  const r = ride(at(23, 33), at(24, 8), [['boarded', at(23, 45)], ['arrived', at(24, 40)]]);
  expect(rideDelays(r)).toEqual({ departure: 12, arrival: 32 });
});
test('scheduled before midnight, actually arrived after it', () => {
  const sched = at(23, 54);
  expect(delayMinutes(sched, resolveClock('00:04', sched))).toBe(10);
});
test('late starts at 5 minutes', () => {
  expect([null, -2, 4, 5].map(isLate)).toEqual([false, false, false, true]);
});
test('compensation reminder starts at exactly 30 minutes', () => {
  expect([null, 29, 30, 61].map(needsCompensationCheck)).toEqual([false, false, true, true]);
  expect(needsCompensationCheck(delayMinutes(at(8, 8), at(8, 37, 59)))).toBe(false);
});
test('summary: early arrivals do not cancel lost minutes, unmeasured rides are not counted as on time', () => {
  const dep = at(7, 33), arr = at(8, 8);
  expect(summarize([
    ride(dep, arr, [['arrived', at(8, 0)]]),
    ride(dep, arr, [['arrived', at(8, 11)]]),
    ride(dep, arr, [['arrived', at(8, 43)]]),
    ride(dep, arr, [['boarded', at(7, 33)]]),
  ])).toEqual({ rides: 4, measured: 3, late: 1, lostMinutes: 38, compensation: 1 });
});
