import { expect, test } from 'vitest';
import { openBusStride } from '../src/sources/openBusStride.ts';

const row = (train: string, t: string, extra = {}) => ({ recorded_at_time: t, lat: 31.8, lon: 34.8, velocity: 90, siri_ride__vehicle_ref: train, ...extra });
const query = { line: '30042', train: '24', startMs: Date.parse('2026-12-29T04:40:00Z') };
const now = Date.parse('2026-12-29T05:20:00Z');
const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

test('returns the positions of the requested train only', async () => {
  const got = await openBusStride.fetchPositions(query, now, reply([row('24', '2026-12-29T05:05:00+00:00'), row('26', '2026-12-29T05:05:00+00:00')]));
  expect(got).toEqual([{ ms: Date.parse('2026-12-29T05:05:00Z'), lat: 31.8, lon: 34.8, speed: 90 }]);
});
test('skips records without a usable place or time', async () => {
  const got = await openBusStride.fetchPositions(query, now, reply([row('24', '2026-12-29T05:05:00+00:00', { lat: null }), row('24', 'x'), row('24', '2026-12-29T05:05:00+00:00', { lat: 0, lon: 0 })]));
  expect(got).toEqual([]);
});
test('asks only about the line and the time range', async () => {
  let url = '';
  await openBusStride.fetchPositions(query, now, async u => { url = String(u); return new Response('[]'); });
  const q = new URL(url).searchParams;
  expect(q.get('siri_routes__line_ref')).toBe('30042');
  expect(q.get('siri_routes__operator_ref')).toBe('2');
  expect(Date.parse(q.get('recorded_at_time_from')!)).toBeLessThan(query.startMs);
});
test('asks only for the recent past, long ranges make the service slow', async () => {
  let url = '';
  await openBusStride.fetchPositions(query, now + 3 * 3_600_000, async u => { url = String(u); return new Response('[]'); });
  expect(now + 3 * 3_600_000 - Date.parse(new URL(url).searchParams.get('recorded_at_time_from')!)).toBe(45 * 60_000);
});
test('a failing service is an error, not an empty answer', async () => {
  await expect(openBusStride.fetchPositions(query, now, reply({}, 500))).rejects.toThrow();
  await expect(openBusStride.fetchPositions(query, now, reply({ detail: 'x' }))).rejects.toThrow();
});
