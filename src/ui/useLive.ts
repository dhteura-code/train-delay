import { useCallback, useEffect, useState } from 'preact/hooks';
import type { Departure, Position } from '../domain/types.ts';
import type { LiveSource } from '../sources/types.ts';

const EVERY_MS = 60_000;
const KEEP_ASKING_AFTER_ARRIVAL_MS = 60 * 60_000;

export type LiveData = { state: 'loading' | 'error' | 'off' } | { state: 'ok'; positions: Position[] };

export function useNow(everyMs = 15_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, everyMs);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [everyMs]);
  return now;
}

/** Follows one train while the screen is open. */
export function useLive(dep: Departure | null, source: LiveSource | null) {
  const [data, setData] = useState<{ key: string; live: LiveData } | null>(null);
  const [round, setRound] = useState(0);
  const key = dep?.key ?? '';

  useEffect(() => {
    if (!dep || !source) return;
    let current = true;
    const startMs = dep.stops[0]!.depMs;
    const ask = async () => {
      const now = Date.now();
      if (document.hidden) return;
      if (now < startMs || now > dep.arrMs + KEEP_ASKING_AFTER_ARRIVAL_MS) {
        // Nothing to learn yet (or any more), so the service is not bothered.
        setData(d => (d?.key === key && d.live.state === 'ok' ? d : { key, live: { state: 'ok', positions: [] } }));
        return;
      }
      try {
        const positions = await source.fetchPositions({ line: dep.line, train: dep.train, startMs }, now);
        if (current) setData({ key, live: { state: 'ok', positions } });
      } catch {
        // Keep what we have: it is shown with its own time and expires by itself.
        if (current) setData(d => (d?.key === key && d.live.state === 'ok' && d.live.positions.length ? d : { key, live: { state: 'error' } }));
      }
    };
    void ask();
    const id = setInterval(ask, EVERY_MS);
    document.addEventListener('visibilitychange', ask);
    return () => { current = false; clearInterval(id); document.removeEventListener('visibilitychange', ask); };
  }, [key, source, round]);

  const live: LiveData = !source ? { state: 'off' } : data?.key === key ? data.live : { state: 'loading' };
  const refresh = useCallback(() => { setData(null); setRound(r => r + 1); }, []);
  return { live, refresh };
}
