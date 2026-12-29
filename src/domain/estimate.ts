import type { Departure, Position, TimedStop } from './types.ts';

export interface TrustRules { staleAfterMinutes: number; stuckAfterMinutes: number }

/** The public service itself runs about 15 minutes behind, so anything much older is not usable. */
/** On the morning of 29.12.2026, 27 of 29 finished standstills of 15+ minutes were frozen signals, not standing trains. */
export const PUBLIC_FEED: TrustRules = { staleAfterMinutes: 25, stuckAfterMinutes: 10 };
/** The passenger's own phone: always fresh, and when it stays in place the train really stands. */
export const PHONE: TrustRules = { staleAfterMinutes: 3, stuckAfterMinutes: Infinity };
const SAME_PLACE_KM = 0.03;
const AT_STATION_KM = 0.4;
/** Lines between stations are drawn straight, real tracks bend by a few kilometres. */
const OFF_LINE_KM = 7;
const FROZEN_SPEED_KMH = 10;

export type Estimate =
  /** The train already reached the station; `minutes` is the delay measured there. */
  | { kind: 'passed'; minutes: number; asOfMs: number; progress: number }
  /** On the way; assumes the present delay stays as it is. */
  | { kind: 'enroute'; minutes: number; asOfMs: number; progress: number; nearStation: string }
  /** Still at its first station, before departure time. */
  | { kind: 'waiting'; asOfMs: number }
  | { kind: 'unknown'; reason: 'no-data' | 'stale'; asOfMs: number | null }
  /** The signal has not moved for a while: the train may be standing, but more likely the signal froze. */
  | { kind: 'unknown'; reason: 'stuck'; asOfMs: number; sinceMs: number; nearStation: string };

interface Located { ms: number; lat: number; lon: number; progress: number; atStation: boolean; minutes: number }

function km(aLat: number, aLon: number, bLat: number, bLon: number) {
  const x = (bLon - aLon) * 111.3 * Math.cos((aLat * Math.PI) / 180);
  const y = (bLat - aLat) * 111.3;
  return { x, y, length: Math.hypot(x, y) };
}

/** Progress 2.5 means half way between the third and fourth stops. */
function locate(stops: TimedStop[], p: Position): { progress: number; distance: number; atStation: boolean } {
  const distances = stops.map(s => km(s.station.lat, s.station.lon, p.lat, p.lon).length);
  const nearest = distances.indexOf(Math.min(...distances));
  if (distances[nearest]! <= AT_STATION_KM) return { progress: nearest, distance: distances[nearest]!, atStation: true };

  let best = { progress: 0, distance: Infinity, atStation: false };
  for (let i = 0; i + 1 < stops.length; i++) {
    const a = stops[i]!.station, b = stops[i + 1]!.station;
    const ab = km(a.lat, a.lon, b.lat, b.lon), ap = km(a.lat, a.lon, p.lat, p.lon);
    const f = Math.min(1, Math.max(0, (ab.x * ap.x + ab.y * ap.y) / (ab.length ** 2 || 1)));
    const distance = Math.hypot(ap.x - f * ab.x, ap.y - f * ab.y);
    if (distance < best.distance) best = { progress: i + f, distance, atStation: false };
  }
  return best;
}

function plannedMs(stops: TimedStop[], progress: number): number {
  const i = Math.min(Math.floor(progress), stops.length - 1);
  const f = progress - i;
  return f === 0 ? stops[i]!.depMs : stops[i]!.depMs + f * (stops[i + 1]!.arrMs - stops[i]!.depMs);
}

/** Drops repeats of the same spot reported with speed: the signal froze, the train did not. */
function withoutFrozen(sorted: Position[]): Position[] {
  let last: Position | undefined;
  return sorted.filter(p => {
    const frozen = last && p.lat === last.lat && p.lon === last.lon && p.speed > FROZEN_SPEED_KMH;
    if (!frozen) last = p;
    return !frozen;
  });
}

/** Estimated delay at stop `target` (by default, where the passenger boards). */
export function estimateDelay(dep: Departure, positions: Position[], nowMs: number, target = dep.fromIndex, rules = PUBLIC_FEED): Estimate {
  const { stops } = dep;
  const track: Located[] = withoutFrozen([...positions].sort((a, b) => a.ms - b.ms)).flatMap(p => {
    const { progress, distance, atStation } = locate(stops, p);
    if (distance > OFF_LINE_KM) return [];
    return [{ ms: p.ms, lat: p.lat, lon: p.lon, progress, atStation, minutes: Math.round((p.ms - plannedMs(stops, progress)) / 60_000) || 0 }];
  });
  const latest = track.at(-1);
  if (!latest) return { kind: 'unknown', reason: 'no-data', asOfMs: null };

  const reached = target === 0
    ? track.find(t => t.progress > 0 && t.ms >= stops[0]!.depMs)
    : track.find(t => t.progress >= target && t.ms >= stops[0]!.depMs);
  if (reached) return { kind: 'passed', minutes: reached.minutes, asOfMs: latest.ms, progress: latest.progress };

  if (nowMs - latest.ms > rules.staleAfterMinutes * 60_000) return { kind: 'unknown', reason: 'stale', asOfMs: latest.ms };
  if (latest.progress < 0.1 && latest.ms <= stops[0]!.depMs) return { kind: 'waiting', asOfMs: latest.ms };

  const nearStation = stops[Math.round(latest.progress)]!.station.name;
  const lastElsewhere = track.findLastIndex(t => km(t.lat, t.lon, latest.lat, latest.lon).length > SAME_PLACE_KM);
  const sinceMs = Math.max(track[lastElsewhere + 1]!.ms, stops[0]!.depMs);
  if (latest.ms - sinceMs > rules.stuckAfterMinutes * 60_000) return { kind: 'unknown', reason: 'stuck', asOfMs: latest.ms, sinceMs, nearStation };
  return { kind: 'enroute', minutes: latest.minutes, asOfMs: latest.ms, progress: latest.progress, nearStation };
}
