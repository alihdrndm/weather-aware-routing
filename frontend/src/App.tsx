import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import LinearProgress from '@mui/material/LinearProgress';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import dayjs from 'dayjs';
import { Suspense, lazy, useCallback, useState } from 'react';

import { describeError, usesFixture } from './api';
import { RouteCards } from './components/RouteCards';
import { RouteDetail } from './components/RouteDetail';
import { TripForm, toRequest } from './components/TripForm';
import type { TripDraft } from './components/TripForm';
import { nextFullHour } from './format';
import { usePlan, useServerAwake } from './hooks/usePlan';
import type { PlanRequest } from './types';

const MapPane = lazy(() => import('./components/MapPane'));

const PANEL_WIDTH = 432;

function exampleDraft(): TripDraft {
  return {
    origin: { lat: 41.8781, lon: -87.6298, label: 'Chicago, Illinois' },
    destination: { lat: 39.7392, lon: -104.9903, label: 'Denver, Colorado' },
    departure: dayjs(nextFullHour()),
    load: '36000',
    interval: 25,
  };
}

export default function App() {
  const [draft, setDraft] = useState<TripDraft>(() => ({
    origin: null,
    destination: null,
    departure: dayjs(nextFullHour()),
    load: '',
    interval: 25,
  }));
  const [selectedId, setSelectedId] = useState<string>();
  const server = useServerAwake();
  const plan = usePlan();
  const { mutate } = plan;

  const submit = useCallback(
    (request: PlanRequest) =>
      mutate(request, { onSuccess: (result) => setSelectedId(result.recommended_id) }),
    [mutate],
  );

  const tryExample = useCallback(() => {
    const example = exampleDraft();
    setDraft(example);
    const request = toRequest(example);
    if (request) submit(request);
  }, [submit]);

  const selected = plan.data?.routes.find((r) => r.id === selectedId);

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

          {!usesFixture && server.isPending && (
            <Alert severity="info">
              Waking up the server. After a quiet spell this takes up to a minute.
            </Alert>
          )}
          {!usesFixture && server.isError && (
            <Alert severity="warning">The server is not answering. Planning may fail.</Alert>
          )}

          <TripForm draft={draft} onChange={setDraft} onSubmit={submit} pending={plan.isPending} />

          {plan.isError && <Alert severity="error">{describeError(plan.error)}</Alert>}

          {plan.isPending && (
            <Stack spacing={1.5} aria-label="Loading routes">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} variant="rounded" height={132} />
              ))}
            </Stack>
          )}

          {plan.data && !plan.isPending && (
            <>
              <section aria-labelledby="routes-heading">
                <Typography
                  id="routes-heading"
                  variant="overline"
                  component="h2"
                  color="text.secondary"
                >
                  Routes, safest first
                </Typography>
                <Box sx={{ mt: 1 }}>
                  <RouteCards
                    plan={plan.data}
                    selectedId={selectedId ?? ''}
                    onSelect={setSelectedId}
                  />
                </Box>
              </section>

              {selected && (
                <section aria-labelledby="detail-heading">
                  <Typography
                    id="detail-heading"
                    variant="overline"
                    component="h2"
                    color="text.secondary"
                  >
                    {selected.label} checkpoints
                  </Typography>
                  <Divider sx={{ mt: 1 }} />
                  <RouteDetail route={selected} />
                </section>
              )}
            </>
          )}
        </Stack>
      </Box>

      <Box
        component="main"
        // On a phone the map comes first so a planned trip is visible without scrolling.
        sx={{ position: 'relative', minHeight: 0, bgcolor: '#eceae4', order: { xs: -1, md: 0 } }}
      >
        {plan.isPending && (
          <LinearProgress sx={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1 }} />
        )}
        <Suspense
          fallback={
            <Skeleton
              variant="rectangular"
              sx={{ position: 'absolute', inset: 0, height: '100%' }}
            />
          }
        >
          <MapPane
            plan={plan.data}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onTryExample={tryExample}
          />
        </Suspense>
      </Box>
    </Box>
  );
}
