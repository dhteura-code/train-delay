import { resolveClock, formatClock } from '../domain/time.ts';
import type { Ride, RideEventType } from '../domain/types.ts';
import type { Store } from '../store.ts';

export const EVENT_NAMES: Record<RideEventType, string> = { boarded: 'עליתי', standing: 'עומדים', arrived: 'הגעתי' };

/** The recorded presses of a ride; each time can be corrected or removed. */
export function EventEditor({ ride, store }: { ride: Ride; store: Store }) {
  return (
    <ul class="events">
      {ride.events.map(e => (
        <li key={e.id}>
          <label for={`${ride.id}-${e.id}`}>{EVENT_NAMES[e.type]}{e.corrected && <small> תוקן</small>}</label>
          <input id={`${ride.id}-${e.id}`} type="time" value={formatClock(e.ms)}
            onChange={ev => {
              const v = ev.currentTarget.value;
              if (v) store.correct(ride.id, e.id, resolveClock(v, e.type === 'arrived' ? ride.schedArrMs : ride.schedDepMs));
            }} />
          <button type="button" class="quiet" aria-label={`מחיקת ${EVENT_NAMES[e.type]} ${formatClock(e.ms)}`} onClick={() => store.removeEvent(ride.id, e.id)}>מחיקה</button>
        </li>
      ))}
    </ul>
  );
}

export function delayText(minutes: number | null, missing: string): string {
  if (minutes === null) return missing;
  if (minutes > 0) return minutes === 1 ? 'איחור של דקה' : `איחור של ${minutes} דק׳`;
  return 'בזמן';
}
