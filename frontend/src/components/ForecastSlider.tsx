import IconButton from '@mui/material/IconButton';
import Slider from '@mui/material/Slider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { addHours, formatClock } from '../format';

const MAX_HOUR = 48;
const PLAY_STEP_MS = 350;
const MARKS = Array.from({ length: MAX_HOUR / 6 + 1 }, (_, i) => ({
  value: i * 6,
  label: i % 2 === 0 ? `${i * 6}h` : undefined,
}));

type Props = {
  departureAt: string;
  /** Called at most once per animation frame with the latest hour. */
  onHourChange: (hour: number) => void;
};

/** Owns the hour so the thumb follows every input; the map hears about it once a frame. */
export function ForecastSlider({ departureAt, onHourChange }: Props) {
  const [hour, setHour] = useState(0);
  const [playing, setPlaying] = useState(false);
  const frame = useRef(0);
  const latest = useRef(hour);

  const changeHour = (value: number) => {
    setHour(value);
    latest.current = value;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      onHourChange(latest.current);
    });
  };

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const isPlaying = playing && hour < MAX_HOUR;

  const step = useEffectEvent(() => changeHour(hour + 1));

  useEffect(() => {
    if (!isPlaying) return;
    const id = setTimeout(step, PLAY_STEP_MS);
    return () => clearTimeout(id);
  }, [isPlaying, hour]);

  const togglePlay = () => {
    if (!isPlaying && hour >= MAX_HOUR) changeHour(0);
    setPlaying(!isPlaying);
  };

  const time = (h: number) => formatClock(addHours(departureAt, h), true);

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
            id="forecast-label"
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
          aria-labelledby="forecast-label"
          value={hour}
          min={0}
          max={MAX_HOUR}
          step={1}
          marks={MARKS}
          onChange={(_, value) => {
            setPlaying(false);
            changeHour(value);
          }}
          getAriaValueText={(h) => `${time(h)}, ${h} hours after departure`}
          size="small"
          sx={{ mt: -0.5, '& .MuiSlider-markLabel': { fontSize: 11, color: 'text.secondary' } }}
        />
      </Stack>
    </Stack>
  );
}
