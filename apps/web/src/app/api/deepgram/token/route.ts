import { createDeepgram, createUserClient } from '@stoodley/workers/lib';
import { handleTokenRequest } from '../../../../server/deepgram/token';


/** POST /api/deepgram/token: mint a short-lived Deepgram token for live lecture recording. */
export async function POST(request: Request): Promise<Response> {
  return handleTokenRequest(request, {
    userClientFor: (jwt) => createUserClient(jwt),
    deepgram: createDeepgram(),
  });
}
