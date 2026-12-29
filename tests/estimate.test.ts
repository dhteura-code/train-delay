import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { estimateDelay } from '../src/domain/estimate.ts';
import { findDepartures } from '../src/domain/schedule.ts';
import { serviceTimeToMs } from '../src/domain/time.ts';
import type { Departure, Position, Schedule } from '../src/domain/types.ts';

// A made-up straight line: four stations 20 km apart, 10 minutes between them. Passenger boards at C.
const T0 = serviceTimeToMs('2026-12-29', 23 * 60 + 40);
const min = (n: number) => T0 + n * 60_000;
const lat = (km: number) => 31 + km / 111;
const dep: Departure = {
  key: 'k', train: '1', line: '1', fromIndex: 2, toIndex: 3, depMs: min(20), arrMs: min(30),
  stops: ['A', 'B', 'C', 'D'].map((n, i) => ({ station: { id: n, name: n, lat: lat(i * 20), lon: 35 }, arrMs: min(i * 10), depMs: min(i * 10) })),
};
const p = (m: number, km: number, speed = 120): Position => ({ ms: min(m), lat: lat(km), lon: 35, speed });

test('nothing received is unknown, never on time', () => {
  expect(estimateDelay(dep, [], min(10))).toEqual({ kind: 'unknown', reason: 'no-data', asOfMs: null });
});
test('a train moving on schedule', () => {
  expect(estimateDelay(dep, [p(13, 26), p(14, 28), p(15, 30)], min(16))).toMatchObject({ kind: 'enroute', minutes: 0 });
});
test('a train running behind, across midnight', () => {
  expect(estimateDelay(dep, [p(21, 24), p(22, 26), p(23, 28)], min(24))).toMatchObject({ kind: 'enroute', minutes: 9, nearStation: 'B', asOfMs: min(23) });
});
test('a train still at its first station before departure tells nothing about delay', () => {
  expect(estimateDelay(dep, [p(-10, 0, 0), p(-1, 0, 0)], min(0))).toEqual({ kind: 'waiting', asOfMs: min(-1) });
});
test('a train still at its first station after departure time is late', () => {
  expect(estimateDelay(dep, [p(-1, 0, 0), p(8, 0, 0)], min(9))).toMatchObject({ kind: 'enroute', minutes: 8 });
});
test('a stopped train keeps getting later', () => {
  expect(estimateDelay(dep, [p(15, 30), p(20, 30, 0), p(25, 30, 0)], min(26))).toMatchObject({ kind: 'enroute', minutes: 10 });
});
test('a signal that never leaves the first station long after departure time is not a delay', () => {
  const e = estimateDelay(dep, [p(-20, 0, 0), p(-1, 0, 0), p(12, 0, 0)], min(13));
  expect(e).toEqual({ kind: 'unknown', reason: 'stuck', asOfMs: min(12), sinceMs: min(0), nearStation: 'A' });
});
test('a long standstill is unknown, since the signal usually froze', () => {
  const e = estimateDelay(dep, [p(13, 26), p(15, 30, 0), p(20, 30, 0), p(26, 30, 0)], min(27));
  expect(e).toMatchObject({ kind: 'unknown', reason: 'stuck', sinceMs: min(15) });
});
test('a train that moves on after a long standstill is estimated again', () => {
  expect(estimateDelay(dep, [p(15, 30, 0), p(30, 30, 0), p(31, 32)], min(32))).toMatchObject({ kind: 'enroute', minutes: 15 });
});
test('a frozen signal is not new information', () => {
  // Same spot at 120 km/h for 30 minutes: only the first record counts, so it goes stale.
  const frozen = [p(14, 28), ...Array.from({ length: 30 }, (_, i) => p(15 + i, 30))];
  expect(estimateDelay(dep, frozen, min(45))).toEqual({ kind: 'unknown', reason: 'stale', asOfMs: min(15) });
});
test('old information is unknown', () => {
  expect(estimateDelay(dep, [p(15, 30)], min(41))).toMatchObject({ kind: 'unknown', reason: 'stale' });
});
test('a position far from the line is ignored', () => {
  expect(estimateDelay(dep, [{ ...p(15, 30), lon: 36 }], min(16))).toMatchObject({ kind: 'unknown', reason: 'no-data' });
});
test('once the train was seen at the passenger station, reports the delay there', () => {
  expect(estimateDelay(dep, [p(25, 34), p(28, 40, 0), p(29, 41), p(33, 50)], min(34))).toMatchObject({ kind: 'passed', minutes: 8 });
});
test('order of the records does not matter', () => {
  expect(estimateDelay(dep, [p(23, 28), p(21, 24), p(22, 26)], min(24))).toMatchObject({ minutes: 9 });
});

// Real recordings of 29 December 2026.
const schedule = JSON.parse(readFileSync('tests/schedule-2026-12-29.json', 'utf8')) as Schedule;
const recorded = JSON.parse(readFileSync('tests/recorded-2026-12-29.json', 'utf8')) as Record<string, Position[]>;
const clock = (h: number, m: number) => serviceTimeToMs('2026-12-29', h * 60 + m);
const real = (from: string, to: string, h: number, m: number, seenUntil: number) => {
  const d = findDepartures(schedule, from, to, clock(h, m), clock(h, m) + 1)[0]!;
  return estimateDelay(d, recorded[d.line]!.filter(x => x.ms <= seenUntil), seenUntil + 14 * 60_000);
};
const HAGANA = '17104', MAZKERET = '17120';

test('real late train: the 08:23 from HaHagana is already flagged late from data recorded by 08:15', () => {
  const e = real(HAGANA, MAZKERET, 8, 23, clock(8, 15));
  expect(e.kind).toBe('enroute');
  expect((e as { minutes: number }).minutes).toBeGreaterThanOrEqual(5);
});
test('real punctual train: the 07:33 from Mazkeret Batya is within 3 minutes by 07:20', () => {
  const e = real(MAZKERET, HAGANA, 7, 33, clock(7, 20));
  expect(e.kind).toBe('enroute');
  expect(Math.abs((e as { minutes: number }).minutes)).toBeLessThanOrEqual(3);
});
test('real frozen signal: a train reported standing in Haifa for 72 minutes is unknown, not over an hour late', () => {
  expect(real(MAZKERET, '17084', 10, 54, clock(10, 23))).toMatchObject({ kind: 'unknown', reason: 'stuck', nearStation: 'בת גלים' });
});
