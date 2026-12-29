import { needsCompensationCheck, rideDelays, summarize } from '../domain/delay.ts';
import { dateOf, formatClock, resolveClock } from '../domain/time.ts';
import type { Store } from '../store.ts';
import { delayText, EventEditor } from './EventEditor.tsx';
import { dayLabel } from './format.ts';
import { CompensationNote } from './TripScreen.tsx';

export function JournalScreen({ store }: { store: Store }) {
  const now = Date.now();
  const rides = [...store.state.rides].sort((a, b) => b.schedDepMs - a.schedDepMs);
  const sum = summarize(rides);
  if (!rides.length) return <main><h1 class="title">יומן נסיעות</h1><section class="block"><p>עוד אין נסיעות. לחיצה על "עליתי" במסך הנסיעה תפתח כאן רישום.</p></section></main>;

  return (
    <main>
      <h1 class="title">יומן נסיעות</h1>
      <dl class="summary">
        <div><dt>נסיעות</dt><dd>{sum.rides}</dd></div>
        <div><dt>איחרו</dt><dd>{sum.late}</dd></div>
        <div><dt>דקות שאבדו</dt><dd>{sum.lostMinutes}</dd></div>
      </dl>
      <p class="hint pad">נסיעה נחשבת מאחרת מ־5 דקות בהגעה.{sum.measured < sum.rides && ` ב־${sum.rides - sum.measured} נסיעות לא סומנה הגעה, והן לא נכללות בחישוב האיחור.`}</p>
      {rides.map(r => {
        const d = rideDelays(r);
        return (
          <section class="block ride" key={r.id}>
            <h2>{dayLabel(dateOf(r.schedDepMs), now)}, {formatClock(r.schedDepMs)}</h2>
            <p>{r.fromName} ← {r.toName}</p>
            <p class="result">יציאה: <b>{delayText(d.departure, 'לא סומנה')}</b> · הגעה: <b>{delayText(d.arrival, 'לא סומנה')}</b></p>
            {needsCompensationCheck(d.arrival) && <CompensationNote />}
            <details>
              <summary>תיקון</summary>
              <EventEditor ride={r} store={store} />
              {d.arrival === null && (
                <div class="row">
                  <label for={`arr-${r.id}`}>הוספת שעת הגעה</label>
                  <input id={`arr-${r.id}`} type="time" onBlur={e => { const v = e.currentTarget.value; if (v) store.addArrival(r.id, resolveClock(v, r.schedArrMs)); }} />
                </div>
              )}
              <button type="button" class="quiet danger" onClick={() => { if (confirm('למחוק את הנסיעה מהיומן? אי אפשר לשחזר אותה.')) store.removeRide(r.id); }}>מחיקת הנסיעה</button>
            </details>
          </section>
        );
      })}
    </main>
  );
}
