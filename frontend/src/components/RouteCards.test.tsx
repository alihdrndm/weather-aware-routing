import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { PlanResponse, Route } from '../types';
import { RouteCards } from './RouteCards';

function route(over: Partial<Route>): Route {
  return {
    id: 'r1',
    label: 'Route A',
    polyline: [],
    distance_mi: 970,
    duration_s: 60_000,
    via: [],
    checkpoints: [],
    miles_by_level: [700, 70, 100, 100, 0],
    avg_level: 0.6,
    rank: 1,
    not_advised: false,
    ...over,
  };
}

const plan: PlanResponse = {
  departure_at: '2026-12-09T14:00:00Z',
  routes: [
    route({
      id: 'r3',
      label: 'Route C',
      rank: 1,
      via: ['I-80', 'I-76'],
      miles_by_level: [820, 125, 100, 0, 0],
    }),
    route({ id: 'r1', label: 'Route A', rank: 2 }),
    route({
      id: 'r2',
      label: 'Route B',
      rank: 3,
      miles_by_level: [750, 25, 75, 100, 75],
      not_advised: true,
    }),
  ],
  recommended_id: 'r3',
  recommendation_reason: 'Fewest severe-risk miles (0 vs 100 on Route A)',
  corridor: { cell_deg: 0.25, hours: 49, cells: [], levels: [] },
};

const card = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}`) });

describe('RouteCards', () => {
  it('marks only the recommended route and says why', () => {
    render(<RouteCards plan={plan} selectedId="r3" onSelect={vi.fn()} />);

    expect(card('Route C')).toHaveTextContent('Recommended');
    expect(card('Route C')).toHaveTextContent('Fewest severe-risk miles (0 vs 100 on Route A)');
    expect(card('Route A')).not.toHaveTextContent('Recommended');
  });

  it('names the main roads, and only the label when they are unknown', () => {
    render(<RouteCards plan={plan} selectedId="r3" onSelect={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Route C · via I-80, I-76' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Route A' })).toBeInTheDocument();
  });

  it('warns on a route with No Travel miles', () => {
    render(<RouteCards plan={plan} selectedId="r3" onSelect={vi.fn()} />);

    expect(card('Route B')).toHaveTextContent('Not advised');
    expect(card('Route B')).toHaveTextContent('75 mi in No Travel conditions');
    expect(card('Route C')).not.toHaveTextContent('Not advised');
  });

  it('selects a route on click and shows which one is selected', async () => {
    const onSelect = vi.fn();
    render(<RouteCards plan={plan} selectedId="r3" onSelect={onSelect} />);

    expect(card('Route C')).toHaveAttribute('aria-pressed', 'true');
    expect(card('Route A')).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(card('Route A'));
    expect(onSelect).toHaveBeenCalledWith('r1');
  });
});
