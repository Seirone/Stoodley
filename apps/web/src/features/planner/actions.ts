import { requestReplan, toggleSessionDone, type StoodleyClient } from '@stoodley/core';

import { demoResolve, isDemo } from '@/lib/demo';

export async function setSessionDone(client: StoodleyClient, id: string, done: boolean): Promise<void> {
  if (isDemo) {
    await demoResolve(null, 100);
    return;
  }
  await toggleSessionDone(client, id, done);
}

export async function replan(client: StoodleyClient): Promise<void> {
  if (isDemo) {
    await demoResolve(null, 900);
    return;
  }
  await requestReplan(client);
}
