import { useEffect, useState } from 'react';

import { PULSE_MS } from '../theme';

/** Where we are in the current radar sweep, 0 to 1, while `active`; null when still. */
export function usePulse(active: boolean): number | null {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!active) return;
    let frame = requestAnimationFrame(function tick(now) {
      setPhase((now % PULSE_MS) / PULSE_MS);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  return active ? phase : null;
}
