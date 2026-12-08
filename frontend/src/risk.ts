import type { Level } from './types';

export const LEVEL_NAMES = ['Low', 'Moderate', 'High', 'Severe', 'No Travel'] as const;

/**
 * Sequential yellow-orange-red, darkening with risk so the order still reads in grayscale
 * and for red-green colorblind users. Low is a pale green so it recedes on the map.
 */
export const LEVEL_COLORS = ['#c6dfa8', '#f6c445', '#f08a33', '#d63a2a', '#6b0f1a'] as const;

type Rgb = [number, number, number];

const LEVEL_RGB: readonly Rgb[] = LEVEL_COLORS.map((hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]);

export function levelRgb(level: number): Rgb {
  return LEVEL_RGB[Math.min(Math.max(level, 0), 4)] as Rgb;
}

export function levelRgba(level: number, alpha: number): [number, number, number, number] {
  return [...levelRgb(level), alpha];
}

export function levelName(level: Level): string {
  return LEVEL_NAMES[level];
}

/** The corridor's flat levels, packed once so hour changes only index into it. */
export function packLevels(levels: readonly number[]): Uint8Array {
  return Uint8Array.from(levels);
}

export function cellLevel(levels: Uint8Array, hours: number, cell: number, hour: number): number {
  return levels[cell * hours + hour] ?? 0;
}
