import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { api } from '../api';
import type { PlanRequest, PlanResponse } from '../types';

/** The plan on screen and its selected route; `key` changes with every new plan. */
export type Shown = { plan: PlanResponse; selectedId: string; key: number };

/**
 * The last successful plan stays on screen while a new one loads or fails;
 * a mutation's own `data` resets on every `mutate()`.
 */
export function usePlanner(serverAwake: boolean) {
  const [shown, setShown] = useState<Shown>();
  const { mutate, isPending, error } = useMutation({
    // A sleeping free host takes about a minute to wake before it even starts planning.
    mutationFn: (request: PlanRequest) => api.plan(request, serverAwake ? 45_000 : 90_000),
    onSuccess: (plan) =>
      setShown((prev) => ({ plan, selectedId: plan.recommended_id, key: (prev?.key ?? 0) + 1 })),
  });

  const submit = useCallback(
    (request: PlanRequest) => {
      // A plan is expensive; a second click while one is in flight must not send another.
      if (!isPending) mutate(request);
    },
    [isPending, mutate],
  );
  const select = useCallback(
    (selectedId: string) => setShown((prev) => prev && { ...prev, selectedId }),
    [],
  );

  return { shown, select, submit, pending: isPending, error };
}

/** Wakes the API on page load; the free host sleeps when idle and takes about a minute. */
export function useServerAwake() {
  return useQuery({
    queryKey: ['health'],
    queryFn: api.health,
    retry: 8,
    retryDelay: 5_000,
    staleTime: Infinity,
  });
}
