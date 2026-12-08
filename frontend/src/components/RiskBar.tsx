import Box from '@mui/material/Box';

import { LEVEL_COLORS, LEVEL_NAMES } from '../risk';
import { formatMiles } from '../format';
import type { Route } from '../types';

/** Miles at each level as one stacked bar, Low on the left. */
export function RiskBar({ milesByLevel }: { milesByLevel: Route['miles_by_level'] }) {
  const summary = milesByLevel
    .map((miles, level) => (miles > 0 ? `${formatMiles(miles)} ${LEVEL_NAMES[level]}` : null))
    .filter(Boolean)
    .join(', ');

  return (
    <Box
      role="img"
      aria-label={`Miles by risk: ${summary}`}
      sx={{ display: 'flex', height: 8, borderRadius: 1, overflow: 'hidden', gap: '2px' }}
    >
      {milesByLevel.map((miles, level) =>
        miles > 0 ? (
          <Box key={level} sx={{ flexGrow: miles, flexBasis: 0, bgcolor: LEVEL_COLORS[level] }} />
        ) : null,
      )}
    </Box>
  );
}
