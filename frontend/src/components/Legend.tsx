import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { LEVELS, LEVEL_NAMES } from '../risk';
import { LevelDot } from './LevelBadge';

export function Legend() {
  return (
    <Stack
      component="ul"
      direction="row"
      aria-label="Risk levels"
      sx={{ listStyle: 'none', m: 0, p: 0, columnGap: 2, rowGap: 0.5, flexWrap: 'wrap' }}
    >
      {LEVELS.map((level) => (
        <Typography
          key={level}
          component="li"
          variant="caption"
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}
        >
          <LevelDot level={level} />
          {LEVEL_NAMES[level]}
        </Typography>
      ))}
    </Stack>
  );
}
