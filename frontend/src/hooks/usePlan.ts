import { useMutation, useQuery } from '@tanstack/react-query';

import { api, usesFixture } from '../api';

export function usePlan() {
  return useMutation({ mutationFn: api.plan });
}

/** Wakes the API on page load; the free host sleeps when idle and takes about a minute. */
export function useServerAwake() {
  return useQuery({
    queryKey: ['health'],
    queryFn: api.health,
    enabled: !usesFixture,
    retry: 8,
    retryDelay: 5_000,
    staleTime: Infinity,
  });
}
