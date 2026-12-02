import { createAdminClient, createClaude, createUserClient, createVoyage } from '@stoodley/workers/lib';
import { after } from 'next/server';
import { handleTutorRequest } from '../../../server/tutor/handle';

export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  return handleTutorRequest(request, {
    userClientFor: (jwt) => createUserClient(jwt),
    admin: createAdminClient(),
    claude: createClaude(),
    voyage: createVoyage(),
    // Keep generating (and storing the reply) after the response closes, up to maxDuration.
    schedule: (work) => after(() => work),
  });
}
