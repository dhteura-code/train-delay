import type { Position, Schedule } from '../domain/types.ts';

export interface ScheduleSource {
  load(): Promise<Schedule>;
}

export interface LiveQuery { line: string; train: string; startMs: number }

export interface LiveSource {
  name: string;
  url: string;
  /** Rejects when the service fails; resolves to an empty list when it has nothing about this train. */
  fetchPositions(query: LiveQuery, nowMs: number, fetchFn?: typeof fetch): Promise<Position[]>;
}
