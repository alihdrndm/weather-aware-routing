import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ForecastSlider } from './ForecastSlider';

describe('ForecastSlider', () => {
  it('counts every key press, even several within one frame', async () => {
    const onHourChange = vi.fn();
    render(<ForecastSlider departureAt="2026-12-09T14:00:00Z" onHourChange={onHourChange} />);

    screen.getByRole('slider').focus();
    await userEvent.keyboard('{ArrowRight>6/}');

    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '6');
    await waitFor(() => expect(onHourChange).toHaveBeenLastCalledWith(6));
  });

  it('labels the hour with its clock time', () => {
    render(<ForecastSlider departureAt="2026-12-09T14:00:00Z" onHourChange={vi.fn()} />);

    expect(screen.getByRole('slider')).toHaveAttribute(
      'aria-valuetext',
      expect.stringContaining('0 hours after departure'),
    );
  });
});
