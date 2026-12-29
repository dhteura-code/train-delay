import { useMemo, useState } from 'preact/hooks';
import { findDepartures } from '../domain/schedule.ts';
import { addDays, dateOf, formatClock, serviceTimeToMs, weekday } from '../domain/time.ts';
import type { Schedule } from '../domain/types.ts';
import { sources } from '../sources/config.ts';
import type { Commute, Direction, Store } from '../store.ts';
import { dayLabel } from './format.ts';

/** First test line, offered as a starting point. */
const MAZKERET_BATYA = '17120', HASHALOM = '17046';

function weekdayTimes(schedule: Schedule, from: string, to: string): string[] {
  const today = dateOf(Date.now());
  const times = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const day = addDays(today, i);
    if (weekday(day) > 4) continue;
    for (const d of findDepartures(schedule, from, to, serviceTimeToMs(day, 0), serviceTimeToMs(day, 1440))) times.add(formatClock(d.depMs));
  }
  return [...times].sort();
}

export function SettingsScreen({ store, schedule, done }: { store: Store; schedule: Schedule; done: () => void }) {
  const { commutes, liveEnabled } = store.state;
  const first = !commutes.morning;
  const [morning, setMorning] = useState<Commute>(commutes.morning ?? { from: MAZKERET_BATYA, to: HASHALOM, time: null });
  const [back, setBack] = useState<Commute>(commutes.back ?? { from: HASHALOM, to: MAZKERET_BATYA, time: null });
  const [backTouched, setBackTouched] = useState(!!commutes.back);
  const morningTimes = useMemo(() => weekdayTimes(schedule, morning.from, morning.to), [schedule, morning.from, morning.to]);
  const backTimes = useMemo(() => weekdayTimes(schedule, back.from, back.to), [schedule, back.from, back.to]);

  const changeMorning = (c: Commute) => {
    setMorning(c);
    if (!backTouched && (c.from !== back.to || c.to !== back.from)) setBack({ from: c.to, to: c.from, time: null });
  };
  const save = (e: Event) => {
    e.preventDefault();
    store.setCommute('morning', morning);
    store.setCommute('back', back);
    done();
  };

  return (
    <main>
      <h1 class="title">{first ? 'לאן נוסעים?' : 'הגדרות'}</h1>
      <form onSubmit={save}>
        <CommuteFields id="morning" title="נסיעת בוקר" value={morning} times={morningTimes} schedule={schedule} change={changeMorning} />
        <CommuteFields id="back" title="נסיעה חזרה" value={back} times={backTimes} schedule={schedule} change={c => { setBackTouched(true); setBack(c); }} />
        <div class="block"><button class="primary" disabled={!morningTimes.length || !backTimes.length}>שמירת הנסיעות</button></div>
      </form>

      <section class="block">
        <h2>מקורות מידע</h2>
        {sources.live && (
          <label class="check"><input type="checkbox" checked={liveEnabled} onChange={e => store.setLiveEnabled(e.currentTarget.checked)} /> מידע חי על מיקום הרכבת</label>
        )}
        <p class="hint">המידע החי מגיע מ<a href={sources.live?.url} target="_blank" rel="noreferrer">{sources.live?.name}</a>, בעיכוב של כרבע שעה. חלק מהרכבות לא נקלטות בו. נשלח אליו רק מספר הקו, בלי פרטים עליך.</p>
        <p class="hint">לוח הזמנים: {schedule.source}, פורסם {dayLabel(dateOf(schedule.publishedMs), Date.now())}, בתוקף עד {dayLabel(schedule.validTo, Date.now())}.</p>
        <p class="hint">הנסיעות והיומן נשמרים רק בטלפון הזה. מיקום הטלפון פועל רק אם מפעילים אותו בזמן נסיעה, ולא נשמר או נשלח. האפליקציה אינה של רכבת ישראל.</p>
      </section>
    </main>
  );
}

function CommuteFields({ id, title, value, times, schedule, change }: {
  id: Direction; title: string; value: Commute; times: string[]; schedule: Schedule; change: (c: Commute) => void;
}) {
  const station = (field: 'from' | 'to', label: string) => (
    <div class="field">
      <label for={`${id}-${field}`}>{label}</label>
      <select id={`${id}-${field}`} value={value[field]} onChange={e => change({ ...value, [field]: e.currentTarget.value, time: null })}>
        {schedule.stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </div>
  );
  return (
    <fieldset class="block">
      <legend>{title}</legend>
      {station('from', 'מתחנת')}
      {station('to', 'לתחנת')}
      {times.length ? (
        <div class="field">
          <label for={`${id}-time`}>רכבת קבועה</label>
          <select id={`${id}-time`} value={value.time ?? ''} onChange={e => change({ ...value, time: e.currentTarget.value || null })}>
            <option value="">הרכבת הבאה</option>
            {value.time && !times.includes(value.time) && <option value={value.time}>{value.time} (לא בלוח השבוע)</option>}
            {times.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      ) : <p class="notice">{value.from === value.to ? 'צריך לבחור שתי תחנות שונות.' : 'אין רכבת ישירה בין התחנות האלה. נסיעה עם החלפה עוד לא נתמכת.'}</p>}
    </fieldset>
  );
}
