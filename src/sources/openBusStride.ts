import type { Position } from '../domain/types.ts';
import type { LiveSource } from './types.ts';

const API = 'https://open-bus-stride-api.hasadna.org.il/siri_vehicle_locations/list';
const ISRAEL_RAILWAYS = '2';
const TIMEOUT_MS = 20_000;
/** Enough to see where the train is now; longer ranges took the service over 10 seconds. */
const LOOK_BACK_MS = 45 * 60_000;

interface Row { recorded_at_time: string; lat: number | null; lon: number | null; velocity: number | null; siri_ride__vehicle_ref: string }

/** Public archive of the ministry's live feed, run by the Public Knowledge Workshop. About 15 minutes behind. */
export const openBusStride: LiveSource = {
  name: 'הסדנא לידע ציבורי',
  url: 'https://open-bus-stride-api.hasadna.org.il/docs',

  async fetchPositions(query, nowMs, fetchFn = fetch) {
    const params = new URLSearchParams({
      limit: '200',
      siri_routes__operator_ref: ISRAEL_RAILWAYS,
      siri_routes__line_ref: query.line,
      recorded_at_time_from: new Date(Math.max(query.startMs - 15 * 60_000, nowMs - LOOK_BACK_MS)).toISOString(),
      recorded_at_time_to: new Date(nowMs).toISOString(),
      order_by: 'recorded_at_time desc',
    });
    const res = await fetchFn(`${API}?${params}`, { signal: AbortSignal.timeout(TIMEOUT_MS), referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(`live ${res.status}`);
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) throw new Error('live: unexpected answer');
    return (rows as Row[]).flatMap((r): Position[] => {
      const ms = Date.parse(r.recorded_at_time);
      if (r.siri_ride__vehicle_ref !== query.train || !r.lat || !r.lon || Number.isNaN(ms)) return [];
      return [{ ms, lat: r.lat, lon: r.lon, speed: r.velocity ?? 0 }];
    });
  },
};
