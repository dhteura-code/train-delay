import { gtfsSchedule } from './gtfsSchedule.ts';
import { openBusStride } from './openBusStride.ts';
import type { LiveSource, ScheduleSource } from './types.ts';

/** The only place that decides which sources the app uses. Set `live` to null to remove live information entirely. */
export const sources: { schedule: ScheduleSource; live: LiveSource | null } = {
  schedule: gtfsSchedule,
  live: openBusStride,
};
