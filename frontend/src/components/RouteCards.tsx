import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { keyframes } from '@mui/material/styles';
import { Fragment, useId, useRef } from 'react';
import type { KeyboardEvent } from 'react';

import { addHours, formatClock, formatDuration, formatMiles } from '../format';
import { ALERT_LEVEL, LEVELS, LEVEL_NAMES } from '../risk';
import { EASE_OUT, REDUCED_MOTION, fadeIn } from '../theme';
import type { PlanResponse } from '../types';
import { LevelDot } from './LevelBadge';
import { RiskBar } from './RiskBar';

const cardEnter = keyframes`from { opacity: 0; transform: translateY(6px); }`;

const ARROW_STEP: Record<string, number> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

type Props = {
  plan: PlanResponse;
  selectedId: string;
  onSelect: (id: string) => void;
  /** Id of the heading that names the group. */
  labelledBy: string;
};

/** One radio group: exactly one route is always selected, and arrow keys move the selection. */
export function RouteCards({ plan, selectedId, onSelect, labelledBy }: Props) {
  const baseId = useId();
  const group = useRef<HTMLDivElement>(null);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = ARROW_STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + plan.routes.length) % plan.routes.length;
    const route = plan.routes[next];
    if (!route) return;
    onSelect(route.id);
    group.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <Stack spacing={1.5} ref={group} role="radiogroup" aria-labelledby={labelledBy}>
      {plan.routes.map((route, index) => {
        const id = `${baseId}-${route.id}`;
        const recommended = route.id === plan.recommended_id;
        const selected = route.id === selectedId;
        const arrival = addHours(plan.departure_at, route.duration_s / 3600);
        const notable = LEVELS.filter((level) => level > 0 && route.miles_by_level[level] > 0)
          .map((level) => ({ level, miles: route.miles_by_level[level] }))
          .reverse();

        return (
          <Card
            key={route.id}
            variant="outlined"
            sx={{
              borderColor: selected ? 'primary.main' : 'divider',
              boxShadow: selected ? (t) => `inset 0 0 0 1px ${t.palette.primary.main}` : 'none',
              transition: `border-color 120ms, box-shadow 120ms, transform 160ms ${EASE_OUT}`,
              // `backwards`, not `both`: a held end frame would override the press scale.
              animation: `${cardEnter} 220ms ${EASE_OUT} ${index * 50}ms backwards`,
              '&:active': { transform: 'scale(0.985)' },
              [`@media ${REDUCED_MOTION}`]: {
                transition: 'none',
                animationName: `${fadeIn}`,
                '&:active': { transform: 'none' },
              },
            }}
          >
            <CardActionArea
              role="radio"
              aria-checked={selected}
              aria-labelledby={`${id}-title`}
              aria-describedby={`${id}-tags ${id}-details`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(route.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              sx={{ p: 2, '&:hover .MuiCardActionArea-focusHighlight': { opacity: 0.03 } }}
            >
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
                <Typography variant="subtitle1" component="h3" id={`${id}-title`}>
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
                <Stack direction="row" spacing={1} id={`${id}-tags`}>
                  {recommended && <Chip label="Recommended" color="primary" size="small" />}
                  {route.not_advised && (
                    <Chip label="Not advised" color="error" variant="outlined" size="small" />
                  )}
                </Stack>
              </Stack>

              <Box id={`${id}-details`}>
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
                  sx={{
                    mt: 1,
                    columnGap: 1.5,
                    rowGap: 0.5,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  <Typography variant="caption" color="text.secondary">
                    Avg risk {route.avg_level.toFixed(1)}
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
                        <LevelDot level={level} size={8} pulse={level >= ALERT_LEVEL} />
                        {formatMiles(miles)} {LEVEL_NAMES[level]}
                      </Typography>
                    ))
                  )}
                </Stack>
              </Box>
            </CardActionArea>
          </Card>
        );
      })}
    </Stack>
  );
}
