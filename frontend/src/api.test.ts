import { afterEach, describe, expect, it, vi } from 'vitest';

import { api, ApiError, describeError } from './api';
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

describe('describeError', () => {
  it('asks the user to wait when plans are rate limited', () => {
    expect(describeError(new ApiError(429, 'Request was throttled.'))).toBe(
      'Too many plans in a minute. Wait a moment and try again.',
    );
  });
});
