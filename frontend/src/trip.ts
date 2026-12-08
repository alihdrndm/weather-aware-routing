import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';

import { nextFullHour } from './format';
import type { Interval, Place, PlanRequest } from './types';

/** The trip form as the user is filling it in. */
export type TripDraft = {
  origin: Place | null;
  destination: Place | null;
  departure: Dayjs | null;
  load: string;
  interval: Interval;
};

export const INTERVALS: Interval[] = [10, 25, 50];
// Cargo only: with a ~35,000 lb empty truck this keeps gross at the 80,000 lb Interstate limit.
export const MAX_LOAD_LB = 45_000;
// The API's limit: the trip and the 48-hour corridor must fit in the forecast.
export const MAX_DAYS_AHEAD = 7;

export function newDraft(overrides: Partial<TripDraft> = {}): TripDraft {
  return {
    origin: null,
    destination: null,
    departure: dayjs(nextFullHour()),
    load: '',
    interval: 25,
    ...overrides,
  };
}

export function exampleDraft(): TripDraft {
  return newDraft({
    origin: { lat: 41.8781, lon: -87.6298, label: 'Chicago, Illinois' },
    destination: { lat: 39.7392, lon: -104.9903, label: 'Denver, Colorado' },
    load: '36000',
  });
}

export function loadError(load: string): string | null {
  const lb = Number(load);
  if (load === '' || !Number.isInteger(lb) || lb < 1 || lb > MAX_LOAD_LB) {
    return `Whole pounds, 1 to ${MAX_LOAD_LB.toLocaleString()} (80,000 lb gross limit)`;
  }
  return null;
}

export function departureError(departure: Dayjs | null): string | null {
  if (!departure?.isValid()) return 'Pick a date and time';
  // Matches the API, which allows five minutes of clock skew.
  if (departure.isBefore(dayjs().subtract(5, 'minute'))) return 'Departure is in the past';
  if (departure.isAfter(dayjs().add(MAX_DAYS_AHEAD, 'day'))) {
    return `Departure must be within ${MAX_DAYS_AHEAD} days`;
  }
  return null;
}

/** The request for a valid draft, or null while something is missing or wrong. */
export function toRequest(draft: TripDraft): PlanRequest | null {
  const { origin, destination, departure } = draft;
  if (!origin || !destination || !departure || loadError(draft.load) || departureError(departure)) {
    return null;
  }
  return {
    origin,
    destination,
    departure_at: departure.toISOString(),
    load_lb: Number(draft.load),
    interval_mi: draft.interval,
  };
}
