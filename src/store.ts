import type { Departure, Ride, RideEventType } from './domain/types.ts';

export const KEY = 'train-delay-v1';

export type Direction = 'morning' | 'back';
export interface Commute { from: string; to: string; time: string | null }
export interface ManualTime { key: string; expectedMs: number; enteredMs: number }
export interface State {
  commutes: Record<Direction, Commute | null>;
  rides: Ride[];
  manual: ManualTime | null;
  liveEnabled: boolean;
}

const empty = (): State => ({ commutes: { morning: null, back: null }, rides: [], manual: null, liveEnabled: true });

/** Everything the app remembers. Stays on this phone. */
export function createStore(disk: Pick<Storage, 'getItem' | 'setItem'>) {
  let state = empty();
  let saveFailed = false;
  const listeners = new Set<() => void>();

  const raw = disk.getItem(KEY);
  if (raw) {
    try {
      const saved = JSON.parse(raw) as Partial<State>;
      state = { ...state, ...saved, rides: Array.isArray(saved.rides) ? saved.rides : [] };
    } catch {
      disk.setItem(`${KEY}-unreadable-${Date.now()}`, raw);
    }
  }

  function update(change: Partial<State>) {
    state = { ...state, ...change };
    try { disk.setItem(KEY, JSON.stringify(state)); saveFailed = false; } catch { saveFailed = true; }
    listeners.forEach(l => l());
  }
  const updateRide = (id: string, change: (r: Ride) => Ride) =>
    update({ rides: state.rides.map(r => (r.id === id ? change(r) : r)).filter(r => r.events.length) });

  return {
    get state() { return state; },
    get saveFailed() { return saveFailed; },
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },

    setCommute(direction: Direction, commute: Commute) { update({ commutes: { ...state.commutes, [direction]: commute } }); },
    setLiveEnabled(liveEnabled: boolean) { update({ liveEnabled }); },
    setManual(manual: ManualTime | null) { update({ manual }); },

    press(dep: Departure, type: RideEventType, ms: number) {
      const existing = state.rides.find(r => r.id === dep.key);
      if (type !== 'standing' && existing?.events.some(e => e.type === type)) return;
      const from = dep.stops[dep.fromIndex]!.station, to = dep.stops[dep.toIndex]!.station;
      const ride: Ride = existing ?? {
        id: dep.key, train: dep.train, fromId: from.id, fromName: from.name, toId: to.id, toName: to.name,
        schedDepMs: dep.depMs, schedArrMs: dep.arrMs, events: [],
      };
      const nextId = 1 + Math.max(0, ...ride.events.map(e => Number(e.id)));
      const updated = { ...ride, events: [...ride.events, { id: String(nextId), type, ms, corrected: false }] };
      update({ rides: existing ? state.rides.map(r => (r.id === dep.key ? updated : r)) : [updated, ...state.rides] });
    },
    addArrival(rideId: string, ms: number) {
      updateRide(rideId, r => r.events.some(e => e.type === 'arrived') ? r
        : { ...r, events: [...r.events, { id: String(1 + Math.max(0, ...r.events.map(e => Number(e.id)))), type: 'arrived', ms, corrected: true }] });
    },
    correct(rideId: string, eventId: string, ms: number) {
      updateRide(rideId, r => ({ ...r, events: r.events.map(e => (e.id === eventId ? { ...e, ms, corrected: true } : e)) }));
    },
    removeEvent(rideId: string, eventId: string) {
      updateRide(rideId, r => ({ ...r, events: r.events.filter(e => e.id !== eventId) }));
    },
    removeRide(rideId: string) { update({ rides: state.rides.filter(r => r.id !== rideId) }); },
  };
}
export type Store = ReturnType<typeof createStore>;
