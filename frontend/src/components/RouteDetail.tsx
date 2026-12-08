import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';

import { formatClock } from '../format';
import type { Route } from '../types';
import { LevelBadge } from './LevelBadge';

function precipitation(rain: number, snow: number): string {
  if (snow > 0 && snow >= rain) return `Snow ${snow.toFixed(2)} in/hr`;
  if (rain > 0) return `Rain ${rain.toFixed(2)} in/hr`;
  return 'Dry';
}

export function RouteDetail({ route }: { route: Route }) {
  return (
    <Table
      size="small"
      aria-label={`Checkpoints on ${route.label}`}
      sx={{
        '& th, & td': { px: 1 },
        '& th:first-of-type, & td:first-of-type': { pl: 0 },
        '& th:last-of-type, & td:last-of-type': { pr: 0 },
      }}
    >
      <TableHead>
        <TableRow>
          <TableCell align="right">Mile</TableCell>
          <TableCell>ETA</TableCell>
          <TableCell>Weather</TableCell>
          <TableCell>Risk</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {route.checkpoints.map((cp) => (
          <TableRow key={cp.mile} sx={{ verticalAlign: 'top' }}>
            <TableCell align="right">{Math.round(cp.mile)}</TableCell>
            <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatClock(cp.eta)}</TableCell>
            <TableCell>
              {Math.round(cp.wind_mph)} mph
              <Typography variant="caption" color="text.secondary" component="div">
                {precipitation(cp.rain_in_hr, cp.snow_in_hr)}
              </Typography>
            </TableCell>
            <TableCell>
              <LevelBadge level={cp.level} />
              {cp.level > 0 && (
                <Typography variant="caption" color="text.secondary" component="div">
                  {cp.reason}
                </Typography>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
