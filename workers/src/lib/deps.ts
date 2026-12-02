import { createClaude, consoleUsageSink, type ClaudeClient, type UsageSink } from './claude';
import { createVoyage, type EmbeddingClient } from './embeddings';
import { createAdminClient, type AdminClient } from './supabase';

/**
 * The clients a worker needs, passed explicitly so logic functions are testable with fakes
 * (src/lib/testing: createTestDeps()). Deepgram / ElevenLabs are created by their own modules.
 */
export interface WorkerDeps {
  db: AdminClient;
  claude: ClaudeClient;
  voyage: EmbeddingClient;
  onUsage: UsageSink;
}

let cached: WorkerDeps | undefined;

/** Real clients from the environment, created once per worker process on first use. */
export function workerDeps(): WorkerDeps {
  cached ??= {
    db: createAdminClient(),
    claude: createClaude(),
    voyage: createVoyage(),
    onUsage: consoleUsageSink,
  };
  return cached;
}

/** Admin client only (for onFailure hooks that must not require AI keys). */
export function adminDb(): AdminClient {
  return cached?.db ?? createAdminClient();
}
