import type { Schedule } from '../domain/types.ts';
import type { ScheduleSource } from './types.ts';

/** The rail part of the ministry's GTFS file, prepared by scripts/update-schedule.ts. */
export const gtfsSchedule: ScheduleSource = {
  async load() {
    const res = await fetch('./schedule.json');
    if (!res.ok) throw new Error(`schedule ${res.status}`);
    return (await res.json()) as Schedule;
  },
};
