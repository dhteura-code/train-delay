// Builds public/schedule.json: only Israel Railways, out of the ministry's national GTFS file.
// Usage: npm run update-schedule            downloads the current file (~150MB)
//        npm run update-schedule -- <zip>   uses a file already on disk
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parse } from 'csv-parse/sync';
import yauzl from 'yauzl';
import type { Schedule, StopTime } from '../src/domain/types.ts';

const URL = 'https://gtfs.mot.gov.il/gtfsfiles/israel-public-transportation.zip';
const RAIL_AGENCY = '2';
const OUT = 'public/schedule.json';
/** The ministry calls this station only "השלום". */
const CLEARER_NAMES: Record<string, string> = { 'השלום': 'תל אביב השלום' };

async function download(): Promise<string> {
  await mkdir('.cache', { recursive: true });
  const file = '.cache/gtfs.zip';
  console.log('מוריד את קובץ לוחות הזמנים (כ-150MB)...');
  const res = await fetch(URL);
  if (!res.ok || !res.body) throw new Error(`ההורדה נכשלה: ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(file + '.part'));
  const published = new Date(res.headers.get('last-modified') ?? Date.now());
  await utimes(file + '.part', published, published);
  await rename(file + '.part', file);
  return file;
}

type Row = Record<string, string>;

/** Streams one CSV out of the zip, keeping only wanted rows. stop_times.txt is ~650MB, so lines are filtered before parsing. */
async function readRows(zipPath: string, name: string, keepLine: (line: string) => boolean, keep: (r: Row) => boolean): Promise<Row[]> {
  const zip = await yauzl.openPromise(zipPath);
  try {
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName !== name) continue;
      const lines = createInterface({ input: await zip.openReadStreamPromise(entry), crlfDelay: Infinity });
      const kept: string[] = [];
      for await (const line of lines) if (!kept.length || keepLine(line)) kept.push(line);
      return (parse(kept.join('\n'), { columns: true, bom: true, relax_quotes: true, skip_empty_lines: true }) as Row[]).filter(keep);
    }
    throw new Error(`${name} חסר בקובץ`);
  } finally {
    zip.close();
  }
}

const minutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h! * 60 + m!; };
const isoDate = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
const all = () => true;

const zipPath = process.argv[2] ?? await download();
const published = (await stat(zipPath)).mtimeMs;

const routes = new Set((await readRows(zipPath, 'routes.txt', all, r => r.agency_id === RAIL_AGENCY)).map(r => r.route_id!));
const trips = await readRows(zipPath, 'trips.txt', l => routes.has(l.slice(0, l.indexOf(','))), r => routes.has(r.route_id!));
const tripIds = new Set(trips.map(t => t.trip_id!));
const serviceIds = new Set(trips.map(t => t.service_id!));
const [calendar, stopTimes, stops] = await Promise.all([
  readRows(zipPath, 'calendar.txt', all, r => serviceIds.has(r.service_id!)),
  readRows(zipPath, 'stop_times.txt', l => tripIds.has(l.slice(0, l.indexOf(','))), all),
  readRows(zipPath, 'stops.txt', all, all),
]);

const usedStops = new Set(stopTimes.map(s => s.stop_id!));
const stations = stops.filter(s => usedStops.has(s.stop_id!))
  .map(s => ({ id: s.stop_code!, gtfsId: s.stop_id!, name: CLEARER_NAMES[s.stop_name!] ?? s.stop_name!.replaceAll("''", '"'), lat: +s.stop_lat!, lon: +s.stop_lon! }))
  .sort((a, b) => a.name.localeCompare(b.name, 'he'));
const stationIndex = new Map(stations.map((s, i) => [s.gtfsId, i]));

const byTrip = Map.groupBy(stopTimes, s => s.trip_id!);
const toStop = (s: Row): StopTime => [
  stationIndex.get(s.stop_id!)!, minutes(s.arrival_time!), minutes(s.departure_time!), s.pickup_type === '1' ? 0 : 1, s.drop_off_type === '1' ? 0 : 1,
];

const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const schedule: Schedule = {
  source: 'משרד התחבורה (GTFS)',
  sourceUrl: URL,
  publishedMs: published,
  validFrom: isoDate(calendar.map(c => c.start_date!).sort()[0]!),
  validTo: isoDate(calendar.map(c => c.end_date!).sort().at(-1)!),
  stations: stations.map(({ gtfsId: _, ...s }) => s),
  services: Object.fromEntries(calendar.map(c => [c.service_id!, { days: days.map(d => +c[d]!), from: isoDate(c.start_date!), to: isoDate(c.end_date!) }])),
  trips: trips.map(t => ({
    id: t.trip_id!, train: t.trip_headsign!, line: t.route_id!, service: t.service_id!,
    stops: (byTrip.get(t.trip_id!) ?? []).sort((a, b) => +a.stop_sequence! - +b.stop_sequence!).map(toStop),
  })),
};

const names = schedule.stations.map(s => s.name);
if (schedule.trips.length < 100 || schedule.stations.length < 40) throw new Error('הקובץ נראה חלקי. הלוח הקודם נשאר כמו שהיה.');
if (new Set(names).size !== names.length) console.warn('שימו לב: יש תחנות עם שם זהה');
if (schedule.trips.some(t => t.stops.length < 2)) throw new Error('יש רכבות בלי תחנות. הלוח הקודם נשאר כמו שהיה.');

await writeFile(OUT, JSON.stringify(schedule));
if (!process.argv[2]) await rm(zipPath);
console.log(`נשמר: ${schedule.stations.length} תחנות, ${schedule.trips.length} רכבות, בתוקף ${schedule.validFrom} עד ${schedule.validTo}`);
