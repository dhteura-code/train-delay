import type { PhoneSource } from './types.ts';

const ROUGH_METERS = 500;
const DENIED = 1;

/** This phone's own location. Only ever read while the passenger asked for it; nothing is sent anywhere. */
export function createPhoneLocation(gps: Pick<Geolocation, 'watchPosition' | 'clearWatch'>): PhoneSource {
  return {
    watch(onPosition, onProblem) {
      const id = gps.watchPosition(
        ({ timestamp, coords }) => {
          if (coords.accuracy > ROUGH_METERS) return;
          onPosition({ ms: timestamp, lat: coords.latitude, lon: coords.longitude, speed: (coords.speed ?? 0) * 3.6 });
        },
        e => onProblem(e.code === DENIED ? 'denied' : 'unavailable'),
        { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 },
      );
      return () => gps.clearWatch(id);
    },
  };
}
