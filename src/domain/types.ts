export interface Station { id: string; name: string; lat: number; lon: number }

/** [station index, arrival, departure, boarding allowed, alighting allowed]. Minutes since the service day began; may exceed 1440. */
export type StopTime = [station: number, arr: number, dep: number, board: 0 | 1, alight: 0 | 1];

export interface Service { days: number[]; from: string; to: string }
export interface Trip { id: string; train: string; line: string; service: string; stops: StopTime[] }

export interface Schedule {
  source: string;
  sourceUrl: string;
  /** When the ministry published the file. */
  publishedMs: number;
  validFrom: string;
  validTo: string;
  stations: Station[];
  services: Record<string, Service>;
  trips: Trip[];
}

export interface TimedStop { station: Station; arrMs: number; depMs: number }

/** One train on one day, between the passenger's two stations. */
export interface Departure {
  key: string;
  train: string;
  line: string;
  depMs: number;
  arrMs: number;
  stops: TimedStop[];
  fromIndex: number;
  toIndex: number;
}

export interface Position { ms: number; lat: number; lon: number; speed: number }

export type RideEventType = 'boarded' | 'standing' | 'arrived';
export interface RideEvent { id: string; type: RideEventType; ms: number; corrected: boolean }
export interface Ride {
  id: string;
  train: string;
  fromId: string; fromName: string;
  toId: string; toName: string;
  schedDepMs: number;
  schedArrMs: number;
  events: RideEvent[];
}
