import { updateSettings, type SettingsPatch, type StoodleyClient } from '@stoodley/core';

import { demoResolve, isDemo } from '@/lib/demo';

export async function saveSettings(client: StoodleyClient, patch: SettingsPatch): Promise<void> {
  if (isDemo) {
    await demoResolve(null, 100);
    return;
  }
  await updateSettings(client, patch);
}
