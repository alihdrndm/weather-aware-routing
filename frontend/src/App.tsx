import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { Suspense, lazy, useId, useState } from 'react';
import type { ReactNode } from 'react';

import { describeError } from './api';
import { ChunkBoundary } from './components/ChunkBoundary';
import { RouteCards } from './components/RouteCards';
import { RouteDetail } from './components/RouteDetail';
import { TripForm } from './components/TripForm';
import { usePlanner, useServerAwake } from './hooks/usePlanner';
import { exampleDraft, newDraft, toRequest } from './trip';
import type { Scenario } from './types';

const MapPane = lazy(() => import('./components/MapPane'));

const PANEL_WIDTH = 432;

const visuallyHidden = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
} as const;

function describeScenario({ wind_mph, rain_in_hr, snow_in_hr }: Scenario): string {
  return [
    wind_mph > 0 && `${wind_mph} mph wind`,
    rain_in_hr > 0 && `${rain_in_hr} in/hr rain`,
    snow_in_hr > 0 && `${snow_in_hr} in/hr snow`,
  ]
    .filter(Boolean)
    .map((part) => `+${part}`)
    .join(', ');
}

function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <Typography id={id} variant="overline" component="h2" color="text.secondary">
      {children}
    </Typography>
  );
}

export default function App() {
  const [draft, setDraft] = useState(() => newDraft());
  const server = useServerAwake();
  const { shown, select, submit, pending, error } = usePlanner(server.isSuccess);
  const routesId = useId();
  const detailId = useId();

  const tryExample = () => {
    const example = exampleDraft();
    setDraft(example);
    const request = toRequest(example);
    if (request) submit(request);
  };

  const selected = shown?.plan.routes.find((r) => r.id === shown.selectedId);
  const recommended = shown?.plan.routes.find((r) => r.id === shown.plan.recommended_id);
  const status = pending
    ? 'Planning routes…'
    : shown
      ? `${shown.plan.routes.length} routes ready, ${recommended?.label} recommended`
      : '';

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: `${PANEL_WIDTH}px 1fr` },
        gridTemplateRows: { xs: '60vh auto', md: '100dvh' },
      }}
    >
      <Box
        component="aside"
        sx={{
          overflowY: 'auto',
          // Reserve the scrollbar's width on both sides so the content edges stay equal.
          scrollbarGutter: 'stable both-edges',
          scrollbarWidth: 'thin',
          bgcolor: 'background.paper',
          borderRight: { md: 1 },
          borderColor: { md: 'divider' },
        }}
      >
        <Stack spacing={3} sx={{ p: 3 }}>
          <header>
            <Typography variant="h1">Weather-aware routing</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Three truck routes, scored by the weather each stretch will see when you get there.
            </Typography>
          </header>

          <TripForm draft={draft} onChange={setDraft} onSubmit={submit} pending={pending} />

          {/* Below the form, so the fields do not jump when the server wakes and this goes away. */}
          {server.isPending && (
            <Alert severity="info">
              Waking up the server. After a quiet spell this takes up to a minute.
            </Alert>
          )}
          {server.isError && (
            <Alert severity="warning">The server is not answering. Planning may fail.</Alert>
          )}

          <Box role="status" sx={visuallyHidden}>
            {status}
          </Box>

          {error && <Alert severity="error">{describeError(error)}</Alert>}

          {shown?.plan.scenario && (
            <Alert severity="warning">
              What-if test: {describeScenario(shown.plan.scenario)} added to the real forecast.
            </Alert>
          )}

          {shown ? (
            <>
              <section aria-labelledby={routesId} aria-busy={pending}>
                <SectionHeading id={routesId}>Routes, safest first</SectionHeading>
                <Box sx={{ mt: 1 }}>
                  <RouteCards
                    // A new plan remounts the cards, so they enter; a new selection does not.
                    key={shown.key}
                    plan={shown.plan}
                    selectedId={shown.selectedId}
                    onSelect={select}
                    labelledBy={routesId}
                  />
                </Box>
              </section>

              {selected && (
                <section aria-labelledby={detailId}>
                  <SectionHeading id={detailId}>{selected.label} checkpoints</SectionHeading>
                  <Divider sx={{ mt: 1 }} />
                  <RouteDetail route={selected} />
                </section>
              )}
            </>
          ) : (
            pending && (
              <Stack spacing={1.5} aria-hidden>
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} variant="rounded" height={132} />
                ))}
              </Stack>
            )
          )}
        </Stack>
      </Box>

      <Box
        component="main"
        // On a phone the map comes first so a planned trip is visible without scrolling.
        sx={{
          position: 'relative',
          minHeight: 0,
          bgcolor: 'background.default',
          order: { xs: -1, md: 0 },
        }}
      >
        {pending && (
          <LinearProgress sx={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1 }} />
        )}
        <ChunkBoundary what="map">
          <Suspense
            fallback={
              <Skeleton
                variant="rectangular"
                sx={{ position: 'absolute', inset: 0, height: '100%' }}
              />
            }
          >
            <MapPane shown={shown} onSelect={select} />
          </Suspense>
        </ChunkBoundary>

        {!shown && (
          <Paper
            variant="outlined"
            sx={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: { md: 0 },
              bottom: { xs: 0, md: 'auto' },
              m: 2,
              mb: { xs: 5, md: 2 },
              maxWidth: 360,
              p: 2.5,
            }}
          >
            <Typography variant="subtitle1" component="h2">
              Plan a weather-aware route
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
              Enter a trip to see three routes, the risk at every checkpoint when the truck gets
              there, and a 48-hour forecast along the way.
            </Typography>
            <Button variant="outlined" onClick={tryExample} disabled={pending}>
              Try Chicago to Denver
            </Button>
          </Paper>
        )}
      </Box>
    </Box>
  );
}
