import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { Fragment } from 'react';

import { addHours, formatClock, formatDuration, formatMiles } from '../format';
import { LEVEL_NAMES } from '../risk';
import type { PlanResponse } from '../types';
import { LevelDot } from './LevelBadge';
import { RiskBar } from './RiskBar';

type Props = {
  plan: PlanResponse;
  selectedId: string;
  onSelect: (id: string) => void;
};

export function RouteCards({ plan, selectedId, onSelect }: Props) {
  return (
    <Stack spacing={1.5} component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {plan.routes.map((route) => {
        const recommended = route.id === plan.recommended_id;
        const selected = route.id === selectedId;
        const arrival = addHours(plan.departure_at, route.duration_s / 3600);
        const notable = route.miles_by_level
          .map((miles, level) => ({ miles, level: level as 0 | 1 | 2 | 3 | 4 }))
          .filter(({ miles, level }) => level > 0 && miles > 0)
          .reverse();

        return (
          <Card
            key={route.id}
            component="li"
            variant="outlined"
            sx={{
              borderColor: selected ? 'primary.main' : 'divider',
              boxShadow: selected ? (t) => `inset 0 0 0 1px ${t.palette.primary.main}` : 'none',
              transition: 'border-color 120ms, box-shadow 120ms',
            }}
          >
            <CardActionArea
              onClick={() => onSelect(route.id)}
              aria-pressed={selected}
              sx={{ p: 2, '&:hover .MuiCardActionArea-focusHighlight': { opacity: 0.03 } }}
            >
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
                <Typography variant="subtitle1" component="h3">
                  {route.label}
                  {route.via.length > 0 && ' · via '}
                  {route.via.map((road, i) => (
                    <Fragment key={road}>
                      {i > 0 && ', '}
                      {/* Browsers break after a hyphen; "I-" and "88" on two lines misread. */}
                      <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
                        {road}
                      </Box>
                    </Fragment>
                  ))}
                </Typography>
                {recommended && <Chip label="Recommended" color="primary" size="small" />}
                {route.not_advised && (
                  <Chip label="Not advised" color="error" variant="outlined" size="small" />
                )}
              </Stack>

              <Typography variant="body2" color="text.secondary">
                {formatMiles(route.distance_mi)} · {formatDuration(route.duration_s)} · arrives{' '}
                {formatClock(arrival)}
              </Typography>

              {recommended && (
                <Typography variant="body2" sx={{ mt: 1, fontWeight: 500 }}>
                  {plan.recommendation_reason}
                </Typography>
              )}
              {route.not_advised && (
                <Typography variant="body2" color="error.main" sx={{ mt: 1, fontWeight: 500 }}>
                  {formatMiles(route.miles_by_level[4])} in No Travel conditions
                </Typography>
              )}

              <Box sx={{ mt: 1.5 }}>
                <RiskBar milesByLevel={route.miles_by_level} />
              </Box>

              <Stack
                direction="row"
                sx={{ mt: 1, columnGap: 1.5, rowGap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}
              >
                <Typography variant="caption" color="text.secondary">
                  Avg risk {route.avg_level.toFixed(2)}
                </Typography>
                {notable.length === 0 ? (
                  <Typography variant="caption" color="text.secondary">
                    Low risk the whole way
                  </Typography>
                ) : (
                  notable.map(({ miles, level }) => (
                    <Typography
                      key={level}
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
                    >
                      <LevelDot level={level} size={8} />
                      {formatMiles(miles)} {LEVEL_NAMES[level]}
                    </Typography>
                  ))
                )}
              </Stack>
            </CardActionArea>
          </Card>
        );
      })}
    </Stack>
  );
}
