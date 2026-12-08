import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { LEVEL_NAMES } from '../risk';
import type { Level } from '../types';
import { LevelDot } from './LevelBadge';

export function Legend() {
  return (
    <Stack
      component="ul"
      direction="row"
      aria-label="Risk levels"
      sx={{ listStyle: 'none', m: 0, p: 0, columnGap: 2, rowGap: 0.5, flexWrap: 'wrap' }}
    >
      {LEVEL_NAMES.map((name, level) => (
        <Typography
          key={name}
          component="li"
          variant="caption"
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}
        >
          <LevelDot level={level as Level} />
          {name}
        </Typography>
      ))}
    </Stack>
  );
}
