import { addDays, dateOf, serviceTimeToMs, weekday } from './time.ts';
import type { Departure, Schedule } from './types.ts';

/** Direct trains leaving `fromId` for `toId` with fromMs <= departure < toMs. */
export function findDepartures(schedule: Schedule, fromId: string, toId: string, fromMs: number, toMs: number): Departure[] {
  const from = schedule.stations.findIndex(s => s.id === fromId);
  const to = schedule.stations.findIndex(s => s.id === toId);
  if (from < 0 || to < 0) return [];

  const candidates = schedule.trips.flatMap(trip => {
    const fromIndex = trip.stops.findIndex(s => s[0] === from && s[3]);
    const toIndex = trip.stops.findIndex((s, i) => i > fromIndex && s[0] === to && s[4]);
    return fromIndex >= 0 && toIndex >= 0 ? [{ trip, fromIndex, toIndex }] : [];
  });

  const found: Departure[] = [];
  // Start one day back: a service day runs past midnight.
  for (let date = addDays(dateOf(fromMs), -1); date <= dateOf(toMs); date = addDays(date, 1)) {
    const day = weekday(date);
    for (const { trip, fromIndex, toIndex } of candidates) {
      const service = schedule.services[trip.service];
      if (!service?.days[day] || date < service.from || date > service.to) continue;
      const depMs = serviceTimeToMs(date, trip.stops[fromIndex]![2]);
      if (depMs < fromMs || depMs >= toMs) continue;
      found.push({
        key: `${date}_${trip.id}`, train: trip.train, line: trip.line, fromIndex, toIndex, depMs,
        arrMs: serviceTimeToMs(date, trip.stops[toIndex]![1]),
        stops: trip.stops.map(([s, arr, dep]) => ({
          station: schedule.stations[s]!, arrMs: serviceTimeToMs(date, arr), depMs: serviceTimeToMs(date, dep),
        })),
      });
    }
  }
  return found.sort((a, b) => a.depMs - b.depMs || a.arrMs - b.arrMs);
}
