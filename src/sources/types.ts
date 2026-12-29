import type { Position, Schedule } from '../domain/types.ts';

export interface ScheduleSource {
  load(): Promise<Schedule>;
}

export type PhoneProblem = 'denied' | 'unavailable';
export interface PhoneSource {
  /** Starts following the phone; returns the function that stops it. */
  watch(onPosition: (p: Position) => void, onProblem: (p: PhoneProblem) => void): () => void;
}

export interface LiveQuery { line: string; train: string; startMs: number }

export interface LiveSource {
  name: string;
  url: string;
  /** Rejects when the service fails; resolves to an empty list when it has nothing about this train. */
  fetchPositions(query: LiveQuery, nowMs: number, fetchFn?: typeof fetch): Promise<Position[]>;
}
