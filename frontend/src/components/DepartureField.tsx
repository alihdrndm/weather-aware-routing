import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';

import { MAX_DAYS_AHEAD } from '../trip';

export type DepartureFieldProps = {
  value: Dayjs | null;
  onChange: (value: Dayjs | null) => void;
  error: boolean;
  helperText: string;
};

/** The picker and its date library, in their own chunk; TripForm loads it lazily. */
export default function DepartureField({
  value,
  onChange,
  error,
  helperText,
}: DepartureFieldProps) {
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <DateTimePicker
        label="Departure"
        value={value}
        onChange={onChange}
        disablePast
        maxDateTime={dayjs().add(MAX_DAYS_AHEAD, 'day')}
        slotProps={{ textField: { error, helperText, required: true } }}
      />
    </LocalizationProvider>
  );
}
