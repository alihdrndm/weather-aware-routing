import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App';
import { plan } from './testing/plan';
import { theme } from './theme';
import type { PlanResponse } from './types';

// The real map needs WebGL; this stand-in shows only whether a plan reaches it.
vi.mock('./components/MapPane', () => ({
  default: ({ shown }: { shown?: { plan: PlanResponse } }) => (
    <p>{shown ? `Map shows ${shown.plan.routes.length} routes` : 'Map is empty'}</p>
  ),
}));

type Pending = { resolve: (res: Response) => void };
let planCalls: Pending[];

beforeEach(() => {
  planCalls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.endsWith('/api/health')) return Promise.resolve(Response.json({ status: 'ok' }));
      return new Promise<Response>((resolve) => planCalls.push({ resolve }));
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function renderApp() {
  render(
    <ThemeProvider theme={theme}>
      <QueryClientProvider client={new QueryClient()}>
        <App />
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

const routeC = () => screen.getByRole('radio', { name: /^Route C/ });

describe('App', () => {
  it('plans the example once, even when the button is clicked twice', async () => {
    renderApp();
    const example = screen.getByRole('button', { name: 'Try Chicago to Denver' });
    fireEvent.click(example);
    fireEvent.click(example);

    await waitFor(() => expect(planCalls).toHaveLength(1));
    planCalls[0]!.resolve(Response.json(plan));
    expect(await screen.findByRole('radio', { name: /^Route C/ })).toBeChecked();
    expect(planCalls).toHaveLength(1);
  });

  it('keeps the last plan on screen while re-planning and after a failed re-plan', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Try Chicago to Denver' }));
    planCalls[0]!.resolve(Response.json(plan));
    await screen.findByRole('radio', { name: /^Route C/ });

    await userEvent.click(screen.getByRole('button', { name: 'Plan routes' }));
    expect(planCalls).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent('Planning routes');
    expect(routeC()).toBeInTheDocument();
    expect(screen.getByText('Map shows 3 routes')).toBeInTheDocument();

    planCalls[1]!.resolve(
      Response.json({ detail: 'The routing service failed.' }, { status: 502 }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('The routing service failed.');
    expect(routeC()).toBeInTheDocument();
    expect(screen.getByText('Map shows 3 routes')).toBeInTheDocument();
  });

  it('selects the new recommendation when a re-plan succeeds', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Try Chicago to Denver' }));
    planCalls[0]!.resolve(Response.json(plan));
    await userEvent.click(await screen.findByRole('radio', { name: /^Route B/ }));

    await userEvent.click(screen.getByRole('button', { name: 'Plan routes' }));
    planCalls[1]!.resolve(Response.json({ ...plan, recommended_id: 'r1' }));

    expect(await screen.findByRole('radio', { name: /^Route A/, checked: true })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('3 routes ready, Route A recommended');
  });
});
