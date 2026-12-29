import { gtfsSchedule } from './gtfsSchedule.ts';
import { openBusStride } from './openBusStride.ts';
import { createPhoneLocation } from './phoneLocation.ts';
import type { LiveSource, PhoneSource, ScheduleSource } from './types.ts';

/** The only place that decides which sources the app uses. Set `live` or `phone` to null to remove it entirely. */
export const sources: { schedule: ScheduleSource; live: LiveSource | null; phone: PhoneSource | null } = {
  schedule: gtfsSchedule,
  live: openBusStride,
  // Browsers give the location only to secure (https) pages.
  phone: isSecureContext && 'geolocation' in navigator ? createPhoneLocation(navigator.geolocation) : null,
};
