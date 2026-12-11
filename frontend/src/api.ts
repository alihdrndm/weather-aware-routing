import type { Place, PlanRequest, PlanResponse } from './types';

const BASE_URL = import.meta.env.VITE_API_URL ?? '';
export const SCENARIO_KEY = 'wx-scenario';

/** A what-if set in DevTools: `localStorage.setItem('wx-scenario', '{"wind_mph":25}')`. */
function storedScenario(): PlanRequest['scenario'] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SCENARIO_KEY) ?? 'null');
    // The API validates the fields; a bad value comes back as a 400 that names `scenario`.
    return value && typeof value === 'object' ? (value as PlanRequest['scenario']) : undefined;
  } catch {
    return undefined;
  }
}

/** The API's error shape, as a thrown value. */
export class ApiError extends Error {
  readonly status: number;
  readonly errors: Record<string, unknown> | undefined;

  constructor(status: number, message: string, errors?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });

  if (res.ok) return (await res.json()) as T;

  const body = (await res.json().catch(() => ({}))) as {
    detail?: string;
    errors?: Record<string, unknown>;
  };
  throw new ApiError(res.status, body.detail ?? res.statusText, body.errors);
}

export const api = {
  health: () => call<{ status: 'ok' }>('/api/health'),
  places: (query: string, signal: AbortSignal) =>
    call<Place[]>(`/api/places?q=${encodeURIComponent(query)}`, { signal }),
  /** Gives up after `timeoutMs`, so a hung upstream cannot leave the button spinning forever. */
  plan: (request: PlanRequest, timeoutMs: number) =>
    call<PlanResponse>('/api/plan', {
      method: 'POST',
      body: JSON.stringify({ ...request, scenario: storedScenario() }),
      signal: AbortSignal.timeout(timeoutMs),
    }),
};

export function describeError(error: unknown): string {
  // By name: the DOMException class differs between realms (test runners, iframes).
  if (error instanceof Error && error.name === 'TimeoutError') {
    return 'The server took too long. Try again; the first plan after a while can take up to a minute while the server wakes.';
  }
  if (error instanceof ApiError) {
    if (error.status === 429) return 'Too many plans in a minute. Wait a moment and try again.';
    if (error.status >= 500 && !error.message) return 'The server failed. Try again in a minute.';
    return error.message || 'Something went wrong on the server.';
  }
  if (error instanceof TypeError) return 'Could not reach the server. Check your connection.';
  return error instanceof Error ? error.message : String(error);
}
