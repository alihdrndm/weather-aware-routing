import type { PlanResponse, Route } from '../types';

export function route(over: Partial<Route>): Route {
  return {
    id: 'r1',
    label: 'Route A',
    polyline: [
      [-87.63, 41.88],
      [-104.99, 39.74],
    ],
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

export const plan: PlanResponse = {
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
  scenario: null,
};
