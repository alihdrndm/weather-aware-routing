import { afterEach, describe, expect, it, vi } from 'vitest';

import { api, ApiError, SCENARIO_KEY, describeError } from './api';
import { exampleDraft, toRequest } from './trip';

afterEach(() => vi.unstubAllGlobals());

describe('api.plan', () => {
  it('gives up after the timeout with a message that explains the wait', async () => {
    // A server that never answers; only the abort signal ends the request.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) =>
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
          ),
      ),
    );

    const error = await api.plan(toRequest(exampleDraft())!, 20).catch((e: unknown) => e);

    expect(describeError(error)).toBe(
      'The server took too long. Try again; the first plan after a while can take up to a minute while the server wakes.',
    );
  });
});

describe('api.plan scenario', () => {
  const sentBody = async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response('{}')));
    vi.stubGlobal('fetch', fetch);
    await api.plan(toRequest(exampleDraft())!, 1_000);
    const init = fetch.mock.calls[0]![1];
    return JSON.parse(init.body as string) as Record<string, unknown>;
  };

  afterEach(() => localStorage.clear());

  it('sends the what-if set in localStorage', async () => {
    localStorage.setItem(SCENARIO_KEY, '{"wind_mph":25}');
    expect((await sentBody()).scenario).toEqual({ wind_mph: 25 });
  });

  it('sends no scenario when the stored value is not JSON', async () => {
    localStorage.setItem(SCENARIO_KEY, '{wind: 25');
    expect(await sentBody()).not.toHaveProperty('scenario');
  });
});

describe('describeError', () => {
  it('asks the user to wait when plans are rate limited', () => {
    expect(describeError(new ApiError(429, 'Request was throttled.'))).toBe(
      'Too many plans in a minute. Wait a moment and try again.',
    );
  });
});
