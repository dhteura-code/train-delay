import { beforeEach, expect, test } from 'vitest';
import { createStore, KEY } from '../src/store.ts';
import type { Departure } from '../src/domain/types.ts';

class MemoryStorage { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } }
let disk: MemoryStorage;
beforeEach(() => { disk = new MemoryStorage(); });

const st = (id: string) => ({ station: { id, name: 'תחנה ' + id, lat: 0, lon: 0 }, arrMs: 0, depMs: 0 });
const dep: Departure = { key: 'k1', train: '24', line: '1', depMs: 1_000_000, arrMs: 4_000_000, fromIndex: 0, toIndex: 1, stops: [st('a'), st('b')] };

test('commutes survive a restart', () => {
  createStore(disk).setCommute('morning', { from: 'a', to: 'b', time: '07:33' });
  expect(createStore(disk).state.commutes.morning).toEqual({ from: 'a', to: 'b', time: '07:33' });
});
test('a press is saved with its time and survives a restart', () => {
  createStore(disk).press(dep, 'boarded', 1_060_000);
  const [ride] = createStore(disk).state.rides;
  expect(ride).toMatchObject({ id: 'k1', train: '24', fromName: 'תחנה a', toName: 'תחנה b', schedDepMs: 1_000_000, schedArrMs: 4_000_000 });
  expect(ride!.events).toMatchObject([{ type: 'boarded', ms: 1_060_000, corrected: false }]);
});
test('boarded and arrived are kept once, standing can repeat', () => {
  const s = createStore(disk);
  s.press(dep, 'boarded', 1); s.press(dep, 'boarded', 2); s.press(dep, 'standing', 3); s.press(dep, 'standing', 4); s.press(dep, 'arrived', 5); s.press(dep, 'arrived', 6);
  expect(s.state.rides[0]!.events.map(e => [e.type, e.ms])).toEqual([['boarded', 1], ['standing', 3], ['standing', 4], ['arrived', 5]]);
});
test('a press can be corrected and is marked as corrected', () => {
  const s = createStore(disk);
  s.press(dep, 'boarded', 1);
  s.correct('k1', s.state.rides[0]!.events[0]!.id, 99);
  expect(createStore(disk).state.rides[0]!.events).toMatchObject([{ ms: 99, corrected: true }]);
});
test('removing the last press removes the empty ride', () => {
  const s = createStore(disk);
  s.press(dep, 'boarded', 1);
  s.removeEvent('k1', s.state.rides[0]!.events[0]!.id);
  expect(s.state.rides).toEqual([]);
});
test('listeners hear about changes', () => {
  const s = createStore(disk); let n = 0;
  s.subscribe(() => n++);
  s.press(dep, 'boarded', 1);
  expect(n).toBe(1);
});
test('unreadable saved data is set aside, not erased', () => {
  disk.setItem(KEY, '{broken');
  const s = createStore(disk);
  expect(s.state.rides).toEqual([]);
  s.press(dep, 'boarded', 1);
  expect([...disk.m.values()]).toContain('{broken');
});
test('reports when the phone refuses to save', () => {
  const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  const s = createStore(full);
  s.press(dep, 'boarded', 1);
  expect(s.saveFailed).toBe(true);
});
