import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Without vitest globals, Testing Library cannot register its own afterEach,
// so rendered trees would accumulate across tests.
afterEach(cleanup);
