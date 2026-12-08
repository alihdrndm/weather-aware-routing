import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { Suspense, lazy, useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';

import { zoneName } from '../format';
import { INTERVALS, departureError, loadError, toRequest } from '../trip';
import type { TripDraft } from '../trip';
import type { Interval, PlanRequest } from '../types';
import type { DepartureFieldProps } from './DepartureField';
import { ChunkBoundary } from './ChunkBoundary';
import { PlaceInput } from './PlaceInput';

// The date picker is about a quarter of the app's code; first paint does not wait for it.
const DepartureField = lazy(() => import('./DepartureField'));

function whenIdle(run: () => void): () => void {
  if ('requestIdleCallback' in window) {
    const id = requestIdleCallback(run, { timeout: 2_000 });
    return () => cancelIdleCallback(id);
  }
  // shortcut: Safari has no requestIdleCallback; a short timeout stands in for it.
  const id = setTimeout(run, 200);
  return () => clearTimeout(id);
}

/** Same label, size and text as the picker, so swapping it in does not move anything. */
function DepartureFallback({
  value,
  error,
  helperText,
  onFocus,
}: DepartureFieldProps & { onFocus: () => void }) {
  return (
    <TextField
      label="Departure"
      value={value?.format('MM/DD/YYYY hh:mm A') ?? ''}
      error={error}
      helperText={helperText}
      required
      // The picker's field ignores the theme's small TextField default.
      size="medium"
      onFocus={onFocus}
      slotProps={{ htmlInput: { readOnly: true } }}
    />
  );
}

type Props = {
  draft: TripDraft;
  onChange: (draft: TripDraft) => void;
  onSubmit: (request: PlanRequest) => void;
  pending: boolean;
};

export function TripForm({ draft, onChange, onSubmit, pending }: Props) {
  const intervalLabelId = useId();
  const [pickerWanted, setPickerWanted] = useState(false);
  useEffect(() => whenIdle(() => setPickerWanted(true)), []);

  const set = <K extends keyof TripDraft>(key: K, value: TripDraft[K]) =>
    onChange({ ...draft, [key]: value });

  const request = toRequest(draft);
  const loadMessage = draft.load === '' ? null : loadError(draft.load);
  const departureMessage = departureError(draft.departure);
  const departure: DepartureFieldProps = {
    value: draft.departure,
    onChange: (value) => set('departure', value),
    error: Boolean(departureMessage),
    helperText: departureMessage ?? `Your time zone, ${zoneName(draft.departure?.toDate())}`,
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (request) onSubmit(request);
  };

  const fallback = <DepartureFallback {...departure} onFocus={() => setPickerWanted(true)} />;

  return (
    <Stack component="form" onSubmit={submit} spacing={2} noValidate>
      <PlaceInput label="Origin" value={draft.origin} onChange={(p) => set('origin', p)} />
      <PlaceInput
        label="Destination"
        value={draft.destination}
        onChange={(p) => set('destination', p)}
      />
      {pickerWanted ? (
        <ChunkBoundary what="date picker">
          <Suspense fallback={fallback}>
            <DepartureField {...departure} />
          </Suspense>
        </ChunkBoundary>
      ) : (
        fallback
      )}
      <TextField
        label="Load"
        // A text field, so the mouse wheel cannot change it; loadError checks the number.
        value={draft.load}
        onChange={(e) => set('load', e.target.value)}
        error={Boolean(loadMessage)}
        helperText={loadMessage}
        required
        slotProps={{
          htmlInput: { inputMode: 'numeric' },
          input: {
            endAdornment: (
              <Typography variant="body2" color="text.secondary" sx={{ pl: 0.5 }}>
                lb
              </Typography>
            ),
          },
        }}
      />
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
        <Typography id={intervalLabelId} variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          Checkpoint every
        </Typography>
        <ToggleButtonGroup
          aria-labelledby={intervalLabelId}
          exclusive
          size="small"
          value={draft.interval}
          onChange={(_, value: Interval | null) => value && set('interval', value)}
        >
          {INTERVALS.map((mi) => (
            <ToggleButton key={mi} value={mi} sx={{ px: 1.75 }}>
              {mi} mi
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Stack>
      <Button type="submit" variant="contained" size="large" disabled={!request} loading={pending}>
        Plan routes
      </Button>
    </Stack>
  );
}
