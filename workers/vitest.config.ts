import { defineConfig } from 'vitest/config';

// Unit tests only. Every third-party service is faked (src/lib/testing); no network, no real keys.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Make an accidental real client fail fast instead of calling a live API.
    env: {
      ANTHROPIC_API_KEY: '',
      VOYAGE_API_KEY: '',
      DEEPGRAM_API_KEY: '',
      ELEVENLABS_API_KEY: '',
      SUPABASE_SECRET_KEY: '',
    },
  },
});
