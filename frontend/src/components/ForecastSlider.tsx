import IconButton from '@mui/material/IconButton';
import Slider from '@mui/material/Slider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useEffect, useEffectEvent, useId, useState } from 'react';

import { addHours, formatClock } from '../format';

const PLAY_STEP_MS = 350;

type Props = {
  departureAt: string;
  /** The last forecast hour, `corridor.hours - 1`. */
  max: number;
  hour: number;
  onHourChange: (hour: number) => void;
};

export function ForecastSlider({ departureAt, max, hour, onHourChange }: Props) {
  const labelId = useId();
  const [playing, setPlaying] = useState(false);
  const isPlaying = playing && hour < max;

  const step = useEffectEvent(() => onHourChange(hour + 1));

  useEffect(() => {
    if (!isPlaying) return;
    const id = setTimeout(step, PLAY_STEP_MS);
    return () => clearTimeout(id);
  }, [isPlaying, hour]);

  const togglePlay = () => {
    if (!isPlaying && hour >= max) onHourChange(0);
    setPlaying(!isPlaying);
  };

  const time = (h: number) => formatClock(addHours(departureAt, h));
  const marks = Array.from({ length: Math.floor(max / 6) + 1 }, (_, i) => ({
    value: i * 6,
    label: i % 2 === 0 ? `${i * 6}h` : undefined,
  }));

  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
      <IconButton
        onClick={togglePlay}
        aria-label={isPlaying ? 'Pause forecast' : 'Play forecast'}
        sx={{ border: 1, borderColor: 'divider', width: 40, height: 40 }}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden fill="currentColor">
          {isPlaying ? (
            <path d="M3 1.5h2.75v11H3zM8.25 1.5H11v11H8.25z" />
          ) : (
            <path d="M3.5 1.5v11l9-5.5z" />
          )}
        </svg>
      </IconButton>
      <Stack sx={{ flex: 1, minWidth: 0 }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Typography
            variant="overline"
            color="text.secondary"
            id={labelId}
            sx={{ display: { xs: 'none', sm: 'block' } }}
          >
            Forecast
          </Typography>
          <Typography
            variant="body2"
            sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
          >
            {time(hour)}
            <Typography component="span" variant="body2" color="text.secondary">
              {' '}
              · +{hour} h
            </Typography>
          </Typography>
        </Stack>
        <Slider
          aria-labelledby={labelId}
          value={hour}
          min={0}
          max={max}
          step={1}
          marks={marks}
          onChange={(_, value) => {
            setPlaying(false);
            onHourChange(value);
          }}
          getAriaValueText={(h) => `${time(h)}, ${h} hours after departure`}
          size="small"
          sx={{
            mt: -0.5,
            '& .MuiSlider-markLabel': { typography: 'caption', color: 'text.secondary' },
          }}
        />
      </Stack>
    </Stack>
  );
}
