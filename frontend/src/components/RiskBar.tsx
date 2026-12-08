import Box from '@mui/material/Box';

import { LEVELS, LEVEL_COLORS, LEVEL_NAMES } from '../risk';
import { formatMiles } from '../format';
import type { Route } from '../types';

/** Miles at each level as one stacked bar, Low on the left. */
export function RiskBar({ milesByLevel }: { milesByLevel: Route['miles_by_level'] }) {
  const present = LEVELS.filter((level) => milesByLevel[level] > 0);
  const summary = present
    .map((level) => `${formatMiles(milesByLevel[level])} ${LEVEL_NAMES[level]}`)
    .join(', ');

  return (
    <Box
      role="img"
      aria-label={`Miles by risk: ${summary}`}
      sx={{ display: 'flex', height: 8, borderRadius: 1, overflow: 'hidden', gap: '2px' }}
    >
      {present.map((level) => (
        <Box
          key={level}
          sx={{ flexGrow: milesByLevel[level], flexBasis: 0, bgcolor: LEVEL_COLORS[level] }}
        />
      ))}
    </Box>
  );
}
