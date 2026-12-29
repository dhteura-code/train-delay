import type { Position } from './domain/types.ts';
import type { PhoneProblem, PhoneSource } from './sources/types.ts';

const KEEP_EVERY_MS = 10_000;
const KEEP_COUNT = 300;

export interface TrackerState { key: string | null; positions: Position[]; problem: PhoneProblem | null }
const idle: TrackerState = { key: null, positions: [], problem: null };

/** Follows the phone during one ride. Positions live in memory only and are forgotten when it stops. */
export function createTracker(source: PhoneSource | null, stillRiding: (key: string) => boolean) {
  let state = idle;
  let stopWatch: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const set = (next: TrackerState) => { state = next; listeners.forEach(l => l()); };
  const end = (problem: PhoneProblem | null = null) => { stopWatch?.(); stopWatch = null; set({ ...idle, problem }); };

  function watch() {
    stopWatch?.();
    stopWatch = source!.watch(
      p => {
        if (!state.key) return;
        if (!stillRiding(state.key)) return end();
        const last = state.positions.at(-1);
        if (last && p.ms - last.ms < KEEP_EVERY_MS) return;
        set({ ...state, problem: null, positions: [...state.positions, p].slice(-KEEP_COUNT) });
      },
      problem => (problem === 'denied' ? end(problem) : set({ ...state, problem })),
    );
  }

  return {
    available: source !== null,
    get state() { return state; },
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
    start(key: string) { if (!source) return; set({ ...idle, key }); watch(); },
    stop() { end(); },
    /** Ends the tracking if the ride is over. */
    check() { if (state.key && !stillRiding(state.key)) end(); },
    /** Phones may drop the watch while the screen is off. */
    resume() { if (state.key) watch(); },
  };
}
export type Tracker = ReturnType<typeof createTracker>;
