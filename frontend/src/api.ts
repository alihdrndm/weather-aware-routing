import type { PlanRequest, PlanResponse } from './types';

const BASE_URL = import.meta.env.VITE_API_URL ?? '';

export const usesFixture = import.meta.env.VITE_USE_FIXTURE === 'true';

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

async function planFromFixture(): Promise<PlanResponse> {
  const { default: plan } = await import('./fixtures/sample-plan.json');
  await new Promise((resolve) => setTimeout(resolve, 600));
  return plan as unknown as PlanResponse;
}

export const api = {
  health: () => call<{ status: 'ok' }>('/api/health'),
  plan: (request: PlanRequest) =>
    usesFixture
      ? planFromFixture()
      : call<PlanResponse>('/api/plan', { method: 'POST', body: JSON.stringify(request) }),
};

export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status >= 500 && !error.message) return 'The server failed. Try again in a minute.';
    return error.message || 'Something went wrong on the server.';
  }
  if (error instanceof TypeError) return 'Could not reach the server. Check your connection.';
  return error instanceof Error ? error.message : String(error);
}
