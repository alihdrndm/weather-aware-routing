import { describe, expect, it } from 'vitest';

import {
  addHours,
  formatClock,
  formatDuration,
  formatMiles,
  nextFullHour,
  zoneName,
} from './format';

// vite.config.ts runs the tests with TZ=America/Chicago.
describe('formatClock', () => {
  it('shows the time in the viewer zone and names the zone', () => {
    // \s: newer ICU puts a narrow no-break space before AM.
    expect(formatClock('2026-12-09T14:00:00Z')).toMatch(/^Wed, 8:00\sAM CST$/);
    expect(zoneName(new Date('2026-07-01T12:00:00Z'))).toBe('CDT');
  });
});

describe('formatDuration', () => {
  it.each([
    [59 * 60, '59 min'],
    [3600, '1 h'],
    [16 * 3600 + 42 * 60, '16 h 42 min'],
    [3600 + 29, '1 h'],
  ])('%i s is "%s"', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});

describe('formatMiles', () => {
  it('rounds to whole miles with separators', () => {
    expect(formatMiles(1046.2)).toBe(`${(1046).toLocaleString()} mi`);
  });
});

describe('forecast time', () => {
  it('adds hours to the departure', () => {
    expect(addHours('2026-12-09T14:00:00Z', 6).toISOString()).toBe('2026-12-09T20:00:00.000Z');
  });
});

describe('departure input', () => {
  it('rounds up to the next full hour', () => {
    const next = nextFullHour(new Date(2026, 0, 5, 23, 41));
    expect(next).toEqual(new Date(2026, 0, 6, 0, 0));
  });
});
