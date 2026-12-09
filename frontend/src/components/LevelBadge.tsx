import Box from '@mui/material/Box';
import { alpha } from '@mui/material/styles';

import { LEVEL_COLORS, LEVEL_NAMES } from '../risk';
import type { Level } from '../types';

export function LevelDot({ level, size = 10 }: { level: Level; size?: number }) {
  return (
    <Box
      component="span"
      aria-hidden
      sx={{
        width: size,
        height: size,
        borderRadius: '50%',
        flexShrink: 0,
        bgcolor: LEVEL_COLORS[level],
        boxShadow: (t) => `inset 0 0 0 1px ${alpha(t.palette.text.primary, 0.15)}`,
      }}
    />
  );
}

/** Color plus the level's name, so the color is never the only cue. */
export function LevelBadge({ level }: { level: Level }) {
  return (
    <Box
      component="span"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, fontWeight: 600 }}
    >
      <LevelDot level={level} />
      {LEVEL_NAMES[level]}
    </Box>
  );
}
