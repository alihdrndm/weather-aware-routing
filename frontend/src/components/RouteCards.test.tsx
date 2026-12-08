import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { plan } from '../testing/plan';
import { RouteCards } from './RouteCards';

const card = (label: string) => screen.getByRole('radio', { name: new RegExp(`^${label}`) });

function renderCards(selectedId = 'r3', onSelect = vi.fn()) {
  render(
    <>
      <h2 id="routes">Routes</h2>
      <RouteCards plan={plan} selectedId={selectedId} onSelect={onSelect} labelledBy="routes" />
    </>,
  );
  return onSelect;
}

describe('RouteCards', () => {
  it('marks only the recommended route and says why', () => {
    renderCards();

    expect(card('Route C')).toHaveTextContent('Recommended');
    expect(card('Route C')).toHaveTextContent('Fewest severe-risk miles (0 vs 100 on Route A)');
    expect(card('Route A')).not.toHaveTextContent('Recommended');
  });

  it('names the main roads, and only the label when they are unknown', () => {
    renderCards();

    expect(screen.getByRole('heading', { name: 'Route C · via I-80, I-76' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Route A' })).toBeInTheDocument();
  });

  it('warns on a route with No Travel miles', () => {
    renderCards();

    expect(card('Route B')).toHaveTextContent('Not advised');
    expect(card('Route B')).toHaveTextContent('75 mi in No Travel conditions');
    expect(card('Route C')).not.toHaveTextContent('Not advised');
  });

  it('is one radio group with the selected route checked', async () => {
    const onSelect = renderCards();

    expect(screen.getByRole('radiogroup', { name: 'Routes' })).toBeInTheDocument();
    expect(card('Route C')).toBeChecked();
    expect(card('Route A')).not.toBeChecked();

    await userEvent.click(card('Route A'));
    expect(onSelect).toHaveBeenCalledWith('r1');
  });

  it('moves the selection and focus with the arrow keys, wrapping at the ends', async () => {
    function Stateful() {
      const [selectedId, setSelectedId] = useState('r3');
      return (
        <RouteCards plan={plan} selectedId={selectedId} onSelect={setSelectedId} labelledBy="x" />
      );
    }
    render(<Stateful />);

    await userEvent.tab();
    expect(card('Route C')).toHaveFocus();

    await userEvent.keyboard('{ArrowDown}');
    expect(card('Route A')).toBeChecked();
    expect(card('Route A')).toHaveFocus();

    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(card('Route B')).toBeChecked();
    expect(card('Route B')).toHaveFocus();
  });
});
