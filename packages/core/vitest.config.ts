import { defineConfig } from 'vitest/config';

// Pure unit tests for @stoodley/core (FSRS mapping, usage helpers, billing helpers). No network, no Supabase:
// query functions are tested with a stubbed client object.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
