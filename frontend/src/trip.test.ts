import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';

import { exampleDraft, toRequest } from './trip';

describe('toRequest', () => {
  it('turns a valid draft into the API request', () => {
    const draft = exampleDraft();
    expect(toRequest(draft)).toEqual({
      origin: draft.origin,
      destination: draft.destination,
      departure_at: draft.departure!.toISOString(),
      load_lb: 36_000,
      interval_mi: 25,
    });
  });

  it.each([
    ['no origin', { origin: null }],
    ['an empty load', { load: '' }],
    ['a fractional load', { load: '1000.5' }],
    ['a load over 45,000 lb', { load: '45001' }],
    ['a departure in the past', { departure: dayjs().subtract(1, 'hour') }],
    ['a departure over 7 days out', { departure: dayjs().add(8, 'day') }],
  ])('refuses %s', (_, change) => {
    expect(toRequest({ ...exampleDraft(), ...change })).toBeNull();
  });
});
