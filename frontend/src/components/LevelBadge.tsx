import Box from '@mui/material/Box';
import { alpha, keyframes } from '@mui/material/styles';

import { LEVEL_COLORS, LEVEL_NAMES } from '../risk';
import { EASE_OUT, PULSE_MS, REDUCED_MOTION } from '../theme';
import type { Level } from '../types';

const ping = keyframes`
  from { transform: scale(1); opacity: 0.6; }
  to { transform: scale(2.6); opacity: 0; }
`;

/** `pulse` adds a radar ring, matching the alert rings on the map. */
export function LevelDot({
  level,
  size = 10,
  pulse = false,
}: {
  level: Level;
  size?: number;
  pulse?: boolean;
}) {
  return (
    <Box
      component="span"
      aria-hidden
      sx={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius: '50%',
        flexShrink: 0,
        bgcolor: LEVEL_COLORS[level],
        boxShadow: (t) => `inset 0 0 0 1px ${alpha(t.palette.text.primary, 0.15)}`,
        ...(pulse && {
          '&::after': {
            content: '""',
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            bgcolor: LEVEL_COLORS[level],
            animation: `${ping} ${PULSE_MS}ms ${EASE_OUT} infinite`,
            [`@media ${REDUCED_MOTION}`]: {
              animation: 'none',
              transform: 'scale(1.8)',
              opacity: 0.3,
            },
          },
        }),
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
