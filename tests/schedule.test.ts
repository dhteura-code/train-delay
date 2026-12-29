import { expect, test } from 'vitest';
import { findDepartures } from '../src/domain/schedule.ts';
import { formatClock, serviceTimeToMs } from '../src/domain/time.ts';
import type { Schedule } from '../src/domain/types.ts';

const st = (id: string) => ({ id, name: id, lat: 0, lon: 0 });
const schedule: Schedule = {
  source: 'test', sourceUrl: '', publishedMs: 0, validFrom: '2026-12-29', validTo: '2027-01-28',
  stations: [st('MB'), st('LOD'), st('TA')],
  services: {
    weekdays: { days: [1, 1, 1, 1, 1, 0, 0], from: '2026-12-29', to: '2027-01-28' },
    oneDay: { days: [1, 1, 1, 1, 1, 1, 1], from: '2026-12-30', to: '2026-12-30' },
  },
  trips: [
    { id: 't2', train: '26', line: '2', service: 'weekdays', stops: [[0, 513, 513, 1, 1], [2, 548, 548, 0, 1]] },
    { id: 't1', train: '24', line: '1', service: 'weekdays', stops: [[0, 453, 453, 1, 1], [1, 467, 467, 0, 1], [2, 488, 488, 0, 1]] },
    { id: 'back', train: '25', line: '3', service: 'weekdays', stops: [[2, 917, 917, 1, 0], [0, 954, 954, 1, 1]] },
    { id: 'night', train: '99', line: '4', service: 'weekdays', stops: [[1, 1427, 1427, 1, 1], [2, 1453, 1453, 0, 1]] },
    { id: 'extra', train: '77', line: '5', service: 'oneDay', stops: [[0, 600, 600, 1, 1], [2, 640, 640, 0, 1]] },
  ],
};
const day = (d: string, a = 0, b = 1440) => [serviceTimeToMs(d, a), serviceTimeToMs(d, b)] as const;
const trains = (from: string, to: string, d: string, a?: number, b?: number) => findDepartures(schedule, from, to, ...day(d, a, b)).map(x => x.train);

test('direct trains in order of departure', () => expect(trains('MB', 'TA', '2026-12-29')).toEqual(['24', '26']));
test('opposite direction is separate', () => expect(trains('TA', 'MB', '2026-12-29')).toEqual(['25']));
test('one-day service runs only on its day', () => expect(trains('MB', 'TA', '2026-12-30')).toEqual(['24', '26', '77']));
test('no trains on a day the service does not run', () => expect(trains('MB', 'TA', '2027-01-01')).toEqual([]));
test('no trains outside the period the file covers', () => expect(trains('MB', 'TA', '2027-02-01')).toEqual([]));
test('cannot board where boarding is not allowed', () => expect(trains('LOD', 'TA', '2026-12-29', 0, 1200)).toEqual([]));
test('a train of the previous service day arrives after midnight', () => {
  const [d] = findDepartures(schedule, 'LOD', 'TA', ...day('2026-12-29', 1200, 1440));
  expect([formatClock(d!.depMs), formatClock(d!.arrMs)]).toEqual(['23:47', '00:13']);
  expect(d!.arrMs - d!.depMs).toBe(26 * 60000);
});
test('looking just after midnight still finds the previous service day', () => {
  const s: Schedule = { ...schedule, trips: [{ id: 'late', train: '98', line: '6', service: 'weekdays', stops: [[0, 1445, 1445, 1, 1], [2, 1480, 1480, 0, 1]] }] };
  expect(findDepartures(s, 'MB', 'TA', ...day('2026-12-30', 0, 60)).map(d => formatClock(d.depMs))).toEqual(['00:05']);
});
