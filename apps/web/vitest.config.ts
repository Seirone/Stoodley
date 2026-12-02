import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    env: { ANTHROPIC_API_KEY: '', VOYAGE_API_KEY: '', SUPABASE_SECRET_KEY: '' },
  },
});
