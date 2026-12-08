import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { ForecastSlider } from './ForecastSlider';

function Stateful({ max }: { max: number }) {
  const [hour, setHour] = useState(0);
  return (
    <ForecastSlider
      departureAt="2026-12-09T14:00:00Z"
      max={max}
      hour={hour}
      onHourChange={setHour}
    />
  );
}

describe('ForecastSlider', () => {
  it('counts every key press', async () => {
    render(<Stateful max={48} />);

    screen.getByRole('slider').focus();
    await userEvent.keyboard('{ArrowRight>6/}');

    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '6');
  });

  it('stops at the last hour the corridor has', async () => {
    render(<Stateful max={23} />);

    screen.getByRole('slider').focus();
    await userEvent.keyboard('{End}');

    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '23');
  });

  it('labels the hour with its clock time and zone', () => {
    render(<Stateful max={48} />);

    // vite.config.ts runs the tests with TZ=America/Chicago.
    expect(screen.getByRole('slider')).toHaveAttribute(
      'aria-valuetext',
      expect.stringMatching(/^Wed, 8:00\sAM CST, 0 hours after departure$/),
    );
  });
});
