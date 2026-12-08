import { describe, expect, it } from 'vitest';

import { LEVEL_COLORS, cellLevel, levelRgb, levelRgba, packLevels } from './risk';

describe('level colors', () => {
  it('maps each level to its palette color as RGB', () => {
    expect(levelRgb(0)).toEqual([0xc6, 0xdf, 0xa8]);
    expect(levelRgb(4)).toEqual([0x6b, 0x0f, 0x1a]);
  });

  it('darkens with every step, so the order survives grayscale', () => {
    const luminance = LEVEL_COLORS.map((_, level) => {
      const [r, g, b] = levelRgb(level);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    });
    for (let i = 1; i < luminance.length; i++) {
      expect(luminance[i]).toBeLessThan(luminance[i - 1]!);
    }
  });

  it('clamps out-of-range levels instead of returning nothing', () => {
    expect(levelRgb(-1)).toEqual(levelRgb(0));
    expect(levelRgb(9)).toEqual(levelRgb(4));
  });

  it('adds the alpha channel', () => {
    expect(levelRgba(2, 115)).toEqual([...levelRgb(2), 115]);
  });
});

describe('corridor levels', () => {
  // Two cells, three hours: cell 0 is 0,1,2 and cell 1 is 3,4,0.
  const levels = packLevels([0, 1, 2, 3, 4, 0]);

  it('reads cell i at hour h from i * hours + h', () => {
    expect(cellLevel(levels, 3, 0, 2)).toBe(2);
    expect(cellLevel(levels, 3, 1, 0)).toBe(3);
    expect(cellLevel(levels, 3, 1, 2)).toBe(0);
  });

  it('packs into one byte per value', () => {
    expect(levels).toBeInstanceOf(Uint8Array);
    expect(levels.byteLength).toBe(6);
  });
});
