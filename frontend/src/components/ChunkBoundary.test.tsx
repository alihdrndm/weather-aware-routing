import { render, screen } from '@testing-library/react';
import { Suspense, lazy } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ChunkBoundary } from './ChunkBoundary';

afterEach(() => vi.restoreAllMocks());

describe('ChunkBoundary', () => {
  it('shows a reload prompt instead of unmounting when a lazy chunk fails', async () => {
    // React reports the caught error on the console; that is expected here.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Broken = lazy(() =>
      Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    );

    render(
      <>
        <p>Rest of the page</p>
        <ChunkBoundary what="map">
          <Suspense fallback={null}>
            <Broken />
          </Suspense>
        </ChunkBoundary>
      </>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('The map could not load.');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.getByText('Rest of the page')).toBeInTheDocument();
  });
});
