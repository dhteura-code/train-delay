import '@fontsource/karantina/hebrew-400.css';
import '@fontsource/karantina/hebrew-700.css';
import '@fontsource/karantina/latin-400.css';
import '@fontsource/karantina/latin-700.css';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-400.css';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-600.css';
import '@fontsource/ibm-plex-sans-hebrew/latin-400.css';
import '@fontsource/ibm-plex-sans-hebrew/latin-600.css';
import './style.css';
import { render } from 'preact';
import { useEffect, useReducer, useState } from 'preact/hooks';
import type { Schedule } from './domain/types.ts';
import { sources } from './sources/config.ts';
import { createStore } from './store.ts';
import { createTracker } from './tracker.ts';
import { JournalScreen } from './ui/JournalScreen.tsx';
import { SettingsScreen } from './ui/SettingsScreen.tsx';
import { TripScreen } from './ui/TripScreen.tsx';

const store = createStore(localStorage);
const tracker = createTracker(sources.phone, key => {
  const ride = store.state.rides.find(r => r.id === key);
  return !!ride && ride.events.some(e => e.type === 'boarded') && !ride.events.some(e => e.type === 'arrived') && Date.now() < ride.schedArrMs + 3 * 3_600_000;
});
store.subscribe(() => tracker.check());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tracker.check(); tracker.resume(); } });
type Tab = 'trip' | 'journal' | 'settings';
const TABS: [Tab, string][] = [['trip', 'הנסיעה שלי'], ['journal', 'יומן'], ['settings', 'הגדרות']];

function App() {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [schedule, setSchedule] = useState<Schedule | 'loading' | 'failed'>('loading');
  const [tab, setTab] = useState<Tab>(store.state.commutes.morning ? 'trip' : 'settings');
  useEffect(() => store.subscribe(() => redraw(0)), []);
  useEffect(() => tracker.subscribe(() => redraw(0)), []);
  const load = () => { setSchedule('loading'); sources.schedule.load().then(setSchedule, () => setSchedule('failed')); };
  useEffect(load, []);
  const go = (t: Tab) => { setTab(t); scrollTo(0, 0); };

  return <>
    {schedule === 'loading' ? <main><p class="block">טוען לוח זמנים…</p></main>
      : schedule === 'failed' ? <main><section class="block"><h1>לוח הזמנים לא נטען</h1><p>צריך חיבור לאינטרנט בפתיחה הראשונה.</p><button type="button" class="primary" onClick={load}>ניסיון נוסף</button></section></main>
      : tab === 'trip' ? <TripScreen store={store} tracker={tracker} schedule={schedule} openSettings={() => go('settings')} />
      : tab === 'journal' ? <JournalScreen store={store} />
      : <SettingsScreen store={store} schedule={schedule} done={() => go('trip')} />}
    <nav>{TABS.map(([t, name]) => <button type="button" key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => go(t)}>{name}</button>)}</nav>
  </>;
}

render(<App />, document.getElementById('app')!);
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('./sw.js').catch(() => {});
