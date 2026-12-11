import type { Level } from './types';

export const LEVELS = [0, 1, 2, 3, 4] as const satisfies readonly Level[];

/** High and worse pulse on the map and in the route cards. */
export const ALERT_LEVEL = 2;

export const LEVEL_NAMES = ['Low', 'Moderate', 'High', 'Severe', 'No Travel'] as const;

/**
 * Sequential yellow-orange-red, darkening with risk so the order still reads in grayscale
 * and for red-green colorblind users. Low is a pale green so it recedes on the map.
 */
export const LEVEL_COLORS = ['#c6dfa8', '#f6c445', '#f08a33', '#d63a2a', '#6b0f1a'] as const;

export type Rgb = [number, number, number];

/** "#1f4e8c" as [31, 78, 140], for deck.gl colors. */
export function hexRgb(hex: string): Rgb {
  const byte = (at: number) => parseInt(hex.slice(at, at + 2), 16);
  return [byte(1), byte(3), byte(5)];
}

export function levelRgba(level: Level, alpha: number): [number, number, number, number] {
  return [...hexRgb(LEVEL_COLORS[level]), alpha];
}

export function cellLevel(levels: readonly Level[], hours: number, cell: number, hour: number) {
  return levels[cell * hours + hour] ?? 0;
}
