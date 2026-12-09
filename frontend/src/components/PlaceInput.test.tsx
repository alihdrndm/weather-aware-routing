import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlaceInput } from './PlaceInput';

const chicago = { lat: 41.88, lon: -87.63, label: 'Chicago, Illinois' };
const dallas = { lat: 32.78, lon: -96.8, label: 'Dallas, Texas' };

function renderInput(onChange = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlaceInput label="Origin" value={chicago} onChange={onChange} />
    </QueryClientProvider>,
  );
  return { onChange, input: screen.getByRole<HTMLInputElement>('combobox', { name: /Origin/ }) };
}

/** Selects the current place's text and types over it, as a user replacing it would. */
async function typeOver(input: HTMLInputElement, text: string) {
  await userEvent.type(input, text, {
    initialSelectionStart: 0,
    initialSelectionEnd: input.value.length,
  });
}

describe('PlaceInput', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json([dallas])),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('picks the new search result on Enter, not the current place', async () => {
    const { input, onChange } = renderInput();
    await typeOver(input, 'Dallas');

    await screen.findByRole('option', { name: 'Dallas, Texas' });
    expect(screen.queryByRole('option', { name: 'Chicago, Illinois' })).not.toBeInTheDocument();

    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(dallas);
  });

  it('keeps the typed text when Enter comes before any result', async () => {
    const { input, onChange } = renderInput();
    await typeOver(input, 'Dallas');
    await userEvent.keyboard('{Enter}');

    expect(input).toHaveValue('Dallas');
    expect(onChange).not.toHaveBeenCalledWith(chicago);
  });

  it('says so when place search keeps failing, instead of loading forever', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ detail: 'The place search did not respond.' }, { status: 502 }),
      ),
    );
    const { input } = renderInput();
    await typeOver(input, 'Dallas');

    // One retry after about a second, then the message.
    expect(
      await screen.findByText(/Place search is not answering/, {}, { timeout: 4000 }),
    ).toBeInTheDocument();
  });
});
