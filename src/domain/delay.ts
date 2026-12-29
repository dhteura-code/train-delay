import type { Ride } from './types.ts';

export const LATE_FROM_MINUTES = 5;
export const COMPENSATION_FROM_MINUTES = 30;

/** Whole minutes after the schedule; negative when early. */
export function delayMinutes(scheduledMs: number, actualMs: number): number {
  return Math.trunc((actualMs - scheduledMs) / 60_000) || 0;
}

export function rideDelays(ride: Ride): { departure: number | null; arrival: number | null } {
  const boarded = ride.events.find(e => e.type === 'boarded');
  const arrived = ride.events.find(e => e.type === 'arrived');
  return {
    departure: boarded ? delayMinutes(ride.schedDepMs, boarded.ms) : null,
    arrival: arrived ? delayMinutes(ride.schedArrMs, arrived.ms) : null,
  };
}

export const isLate = (minutes: number | null): boolean => minutes !== null && minutes >= LATE_FROM_MINUTES;

export const needsCompensationCheck = (minutes: number | null): boolean =>
  minutes !== null && minutes >= COMPENSATION_FROM_MINUTES;

export function summarize(rides: Ride[]) {
  const arrivals = rides.map(r => rideDelays(r).arrival).filter(a => a !== null);
  return {
    rides: rides.length,
    measured: arrivals.length,
    late: arrivals.filter(isLate).length,
    lostMinutes: arrivals.reduce((sum, a) => sum + Math.max(0, a), 0),
    compensation: arrivals.filter(needsCompensationCheck).length,
  };
}
