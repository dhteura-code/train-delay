import { useMemo, useState } from 'preact/hooks';
import { needsCompensationCheck, rideDelays } from '../domain/delay.ts';
import { estimateDelay, PHONE } from '../domain/estimate.ts';
import { findDepartures } from '../domain/schedule.ts';
import { chooseDeparture, describeArrival, describeStatus, type LiveState } from '../domain/status.ts';
import { dateOf, formatClock, resolveClock } from '../domain/time.ts';
import type { Departure, RideEventType, Schedule } from '../domain/types.ts';
import { sources } from '../sources/config.ts';
import type { Direction, Store } from '../store.ts';
import type { Tracker } from '../tracker.ts';
import { delayText, EVENT_NAMES, EventEditor } from './EventEditor.tsx';
import { dayLabel } from './format.ts';
import { useLive, useNow } from './useLive.ts';

const HOUR = 3_600_000;
const BUTTONS: RideEventType[] = ['boarded', 'standing', 'arrived'];

export function TripScreen({ store, tracker, schedule, openSettings }: { store: Store; tracker: Tracker; schedule: Schedule; openSettings: () => void }) {
  const now = useNow();
  const { state } = store;
  const [picked, setPicked] = useState<{ direction: Direction; key: string | null } | null>(null);

  // A ride that began and has not ended keeps its train on screen.
  const open = state.rides.find(r => r.events.length && !r.events.some(e => e.type === 'arrived') && now < r.schedArrMs + 3 * HOUR);
  const openDirection = open && (['morning', 'back'] as const).find(d => state.commutes[d]?.from === open.fromId && state.commutes[d]?.to === open.toId);
  const direction = picked?.direction ?? openDirection ?? (Number(formatClock(now).slice(0, 2)) < 12 ? 'morning' : 'back');
  const commute = state.commutes[direction];

  const minute = Math.floor(now / 60_000);
  const departures = useMemo(
    () => (commute ? findDepartures(schedule, commute.from, commute.to, now - 4 * HOUR, now + 72 * HOUR) : []),
    [schedule, commute, minute],
  );
  const chosen = chooseDeparture(departures, commute?.time ?? null, now);
  const wantedKey = picked?.key ?? (openDirection === direction ? open!.id : null);
  const dep = departures.find(d => d.key === wantedKey) ?? chosen?.departure ?? null;

  const { live, refresh } = useLive(dep, state.liveEnabled ? sources.live : null);

  const switcher = (
    <div class="switch" role="group" aria-label="כיוון הנסיעה">
      {(['morning', 'back'] as const).map(d => (
        <button type="button" key={d} aria-pressed={d === direction} onClick={() => setPicked({ direction: d, key: null })}>{d === 'morning' ? 'בוקר' : 'חזרה'}</button>
      ))}
    </div>
  );

  if (!commute) return <main>{switcher}<section class="block"><p>עוד לא נבחרה נסיעה {direction === 'morning' ? 'לבוקר' : 'לחזרה'}.</p><button type="button" class="primary" onClick={openSettings}>בחירת תחנות</button></section></main>;
  if (!dep) return <main>{switcher}<section class="block"><h1>אין רכבות ישירות בימים הקרובים</h1><p>לוח הזמנים באפליקציה בתוקף עד {dayLabel(schedule.validTo, now)}. אם התאריך עבר, צריך לעדכן אותו.</p></section></main>;

  const from = dep.stops[dep.fromIndex]!.station.name, to = dep.stops[dep.toIndex]!.station.name;
  const ride = state.rides.find(r => r.id === dep.key);
  const delays = ride && rideDelays(ride);
  const manual = state.manual?.key === dep.key ? state.manual : null;
  const estimate = live.state === 'ok' ? estimateDelay(dep, live.positions, now) : null;
  const tracking = tracker.state.key === dep.key;
  const phone = tracking && tracker.state.positions.length ? estimateDelay(dep, tracker.state.positions, now, dep.toIndex, PHONE) : null;
  const status = phone ? describeArrival(dep, phone) : describeStatus(dep, (estimate ? { state: 'ok', estimate } : live) as LiveState, manual, now);
  const shown = phone ?? estimate;
  const progress = shown?.kind === 'enroute' || shown?.kind === 'passed' ? shown.progress : null;

  const onBoard = ride?.events.some(e => e.type === 'boarded') && !ride.events.some(e => e.type === 'arrived');
  const arrival = onBoard && live.state === 'ok' ? estimateDelay(dep, live.positions, now, dep.toIndex) : null;

  const buttonsOpen = now > dep.depMs - HOUR && now < dep.arrMs + 4 * HOUR;
  const at = departures.indexOf(dep);
  const upcoming = departures.findIndex(d => d.depMs >= now);
  const listFrom = Math.max(0, Math.min(at, upcoming < 0 ? at : upcoming) - 1);

  return (
    <main>
      {switcher}
      <section class={`signal ${status.tone}`} aria-live="polite">
        <p class="route">{from} ← {to}</p>
        <h1>{status.headline}</h1>
        {status.detail && <p class="detail">{status.detail}</p>}
        <dl class="times">
          <div><dt>לפי הלוח{dateOf(dep.depMs) !== dateOf(now) && `, ${dayLabel(dateOf(dep.depMs), now)}`}</dt><dd>{formatClock(dep.depMs)}</dd></div>
          {status.expectedMs !== null && <div><dt>{phone ? 'הגעה' : status.tone === 'passed' ? 'יצאה' : 'צפויה'}{status.approximate && ' (משוער)'}</dt><dd class="expected">{formatClock(status.expectedMs)}</dd></div>}
          <div><dt>הגעה לפי הלוח</dt><dd>{formatClock(dep.arrMs)}</dd></div>
        </dl>
        <Track dep={dep} progress={progress} />
        <p class="source">
          <span>{status.source && `${status.source}. `}{status.updatedMs !== null && `נכון ל־${formatClock(status.updatedMs)}.`}</span>
          {!phone && state.liveEnabled && sources.live && <button type="button" onClick={refresh}>רענון</button>}
        </p>
      </section>
      <div class="platform-edge" aria-hidden="true" />

      {chosen?.fixedMissing && !picked?.key && <p class="notice">הרכבת הקבועה של {commute.time} לא מופיעה בלוח ביממה הקרובה. מוצגת הרכבת הבאה.</p>}
      {store.saveFailed && <p class="notice" role="alert">הטלפון לא מאפשר לשמור. לחיצות חדשות יאבדו כשהדף ייסגר.</p>}

      <section class="block">
        <div class="presses">
          {BUTTONS.map(type => {
            const done = ride?.events.filter(e => e.type === type) ?? [];
            const closed = !buttonsOpen || (type !== 'standing' && done.length > 0) || (type === 'standing' && ride?.events.some(e => e.type === 'arrived'));
            return (
              <button type="button" key={type} class={done.length ? 'done' : ''} disabled={closed} onClick={() => store.press(dep, type, Date.now())}>
                {EVENT_NAMES[type]}
                {done.length > 0 && <small>{formatClock(done.at(-1)!.ms)}</small>}
              </button>
            );
          })}
        </div>
        {!buttonsOpen && now < dep.depMs && <p class="hint">הכפתורים נפתחים שעה לפני הרכבת.</p>}
        {!phone && arrival?.kind === 'enroute' && (
          <p class="hint">הגעה ל{to}: {formatClock(dep.arrMs + Math.max(0, arrival.minutes) * 60_000)} (משוער, נכון ל־{formatClock(arrival.asOfMs)})</p>
        )}
        {onBoard && tracker.available && (
          <div class="location">
            <button type="button" aria-pressed={tracking} onClick={() => (tracking ? tracker.stop() : tracker.start(dep.key))}>{tracking ? 'הפסקת מיקום' : 'הפעלת מיקום'}</button>
            <p class="hint" role="status">{
              tracking ? (tracker.state.problem ? 'אין כרגע קליטת מיקום. ממשיכים לנסות.' : tracker.state.positions.length ? 'המיקום פעיל כשהאפליקציה פתוחה, וייפסק בלחיצה על "הגעתי".' : 'מחפשים מיקום…')
              : tracker.state.problem === 'denied' ? 'הגישה למיקום לא אושרה. אפשר לאשר בהגדרות האייפון, תחת פרטיות ואבטחה, שירותי מיקום.'
              : 'מראה איפה הרכבת ומתי נגיע. המיקום נשאר בטלפון ולא נשמר.'
            }</p>
          </div>
        )}
        {ride && delays && <>
          <p class="result">
            יציאה: <b>{delayText(delays.departure, 'לא סומנה')}</b>
            {' · '}הגעה: <b>{delayText(delays.arrival, 'עוד לא')}</b>
          </p>
          {needsCompensationCheck(delays.arrival) && <CompensationNote />}
          <EventEditor ride={ride} store={store} />
        </>}
      </section>

      {now < dep.depMs + 2 * HOUR && (
        <section class="block row">
          <label for="manual">מופיעה שעה אחרת בשלט?</label>
          <input id="manual" type="time" value={manual ? formatClock(manual.expectedMs) : ''} onChange={e => {
            const v = e.currentTarget.value;
            store.setManual(v ? { key: dep.key, expectedMs: resolveClock(v, dep.depMs), enteredMs: Date.now() } : null);
          }} />
          {manual && <button type="button" class="quiet" onClick={() => store.setManual(null)}>ביטול</button>}
        </section>
      )}

      <section class="block">
        <h2>רכבות אחרות</h2>
        <ul class="trains">
          {departures.slice(listFrom, listFrom + 7).map(d => (
            <li key={d.key}>
              <button type="button" aria-pressed={d.key === dep.key} onClick={() => setPicked({ direction, key: d.key })}>
                <b>{formatClock(d.depMs)}</b> ← {formatClock(d.arrMs)}
                <small>{dateOf(d.depMs) === dateOf(now) ? `רכבת ${d.train}` : dayLabel(dateOf(d.depMs), now)}</small>
              </button>
            </li>
          ))}
        </ul>
        <p class="hint">לוח מתוכנן של משרד התחבורה, פורסם {dayLabel(dateOf(schedule.publishedMs), now)}. ייתכנו שינויים, במיוחד בחגים.</p>
      </section>
    </main>
  );
}

export function CompensationNote() {
  return <p class="notice">איחור של 30 דקות ומעלה בהגעה. כדאי לבדוק זכאות לפיצוי <a href="https://www.rail.co.il/" target="_blank" rel="noreferrer">באתר רכבת ישראל</a>.</p>;
}

/** The train's own line up to the passenger's destination, with the last place it was seen. */
function Track({ dep, progress }: { dep: Departure; progress: number | null }) {
  const last = dep.toIndex;
  const place = (i: number) => `${(Math.min(i, last) / last) * 100}%`;
  const share = dep.fromIndex / last;
  const name = (i: number) => dep.stops[i]!.station.name;
  const seen = progress === null ? 'מיקום הרכבת לא ידוע' : `הרכבת נראתה לאחרונה ליד ${name(Math.min(Math.round(progress), dep.stops.length - 1))}`;
  return (
    <div class="track" role="img" aria-label={`מ${name(0)} עד ${name(last)}. ${seen}.`}>
      <span class="stop-name mine" style={{ '--at': place(dep.fromIndex), '--shift': share < .2 ? '0%' : share > .8 ? '100%' : '50%' }}>{name(dep.fromIndex)}</span>
      <div class="rail">
        {dep.stops.slice(0, last + 1).map((s, i) => <i key={s.station.id} class={i === dep.fromIndex || i === last ? 'mine' : ''} style={{ '--at': place(i) }} />)}
        {progress !== null && <em style={{ '--at': place(progress) }} />}
      </div>
      <div class="ends"><span>{dep.fromIndex > 0 && name(0)}</span><span>{name(last)}</span></div>
    </div>
  );
}
