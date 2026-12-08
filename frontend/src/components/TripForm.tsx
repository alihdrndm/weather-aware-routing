import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import type { FormEvent } from 'react';

import type { Interval, Place, PlanRequest } from '../types';
import { PlaceInput } from './PlaceInput';

export type TripDraft = {
  origin: Place | null;
  destination: Place | null;
  departure: Dayjs | null;
  load: string;
  interval: Interval;
};

const INTERVALS: Interval[] = [10, 25, 50];
// Cargo only: with a ~35,000 lb empty truck this keeps gross at the 80,000 lb Interstate limit.
const MAX_LOAD_LB = 45_000;
// The API's limit: the trip and the 48-hour corridor must fit in the forecast.
const MAX_DAYS_AHEAD = 7;

function loadError(load: string): string | null {
  const lb = Number(load);
  if (load === '' || !Number.isInteger(lb) || lb < 1 || lb > MAX_LOAD_LB) {
    return `Whole pounds, 1 to ${MAX_LOAD_LB.toLocaleString()} (80,000 lb gross limit)`;
  }
  return null;
}

function departureError(departure: Dayjs | null): string | null {
  if (!departure?.isValid()) return 'Pick a date and time';
  // Matches the API, which allows five minutes of clock skew.
  if (departure.isBefore(dayjs().subtract(5, 'minute'))) return 'Departure is in the past';
  if (departure.isAfter(dayjs().add(MAX_DAYS_AHEAD, 'day'))) {
    return `Departure must be within ${MAX_DAYS_AHEAD} days`;
  }
  return null;
}

/** The request for a valid draft, or null while something is missing or wrong. */
export function toRequest(draft: TripDraft): PlanRequest | null {
  const { origin, destination, departure } = draft;
  if (!origin || !destination || !departure || loadError(draft.load) || departureError(departure)) {
    return null;
  }
  return {
    origin,
    destination,
    departure_at: departure.toISOString(),
    load_lb: Number(draft.load),
    interval_mi: draft.interval,
  };
}

type Props = {
  draft: TripDraft;
  onChange: (draft: TripDraft) => void;
  onSubmit: (request: PlanRequest) => void;
  pending: boolean;
};

export function TripForm({ draft, onChange, onSubmit, pending }: Props) {
  const set = <K extends keyof TripDraft>(key: K, value: TripDraft[K]) =>
    onChange({ ...draft, [key]: value });

  const request = toRequest(draft);
  const loadMessage = draft.load === '' ? null : loadError(draft.load);
  const departureMessage = departureError(draft.departure);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (request) onSubmit(request);
  };

  return (
    <Stack component="form" onSubmit={submit} spacing={2} noValidate>
      <PlaceInput label="Origin" value={draft.origin} onChange={(p) => set('origin', p)} />
      <PlaceInput
        label="Destination"
        value={draft.destination}
        onChange={(p) => set('destination', p)}
      />
      <DateTimePicker
        label="Departure"
        value={draft.departure}
        onChange={(value) => set('departure', value)}
        disablePast
        maxDateTime={dayjs().add(MAX_DAYS_AHEAD, 'day')}
        slotProps={{
          textField: {
            error: Boolean(departureMessage),
            helperText: departureMessage,
            required: true,
          },
        }}
      />
      <TextField
        label="Load"
        type="number"
        value={draft.load}
        onChange={(e) => set('load', e.target.value)}
        error={Boolean(loadMessage)}
        helperText={loadMessage}
        required
        slotProps={{
          htmlInput: { min: 1, max: MAX_LOAD_LB, step: 500, inputMode: 'numeric' },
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
        <Typography id="interval-label" variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          Checkpoint every
        </Typography>
        <ToggleButtonGroup
          aria-labelledby="interval-label"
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
