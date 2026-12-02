import type { StoodleyClient } from '../client';
import { onboardingSchema, pushRegistrationSchema, settingsPatchSchema, type OnboardingInput, type PushRegistration, type SettingsPatch } from '../schemas';
import type { Profile } from '../types';
import { StoodleyError } from '../errors';
import { binarySize, check, currentUserId, parseInput, unwrap, type BinaryFile } from './_util';

export async function getProfile(client: StoodleyClient): Promise<Profile> {
  return unwrap(await client.from('profiles').select('*').single());
}

/** Saves the onboarding answers and sets onboarded_at. */
export async function completeOnboarding(client: StoodleyClient, input: OnboardingInput): Promise<Profile> {
  const v = parseInput(onboardingSchema, input);
  const uid = await currentUserId(client);
  return unwrap(
    await client
      .from('profiles')
      .update({ ...v, onboarded_at: new Date().toISOString() })
      .eq('id', uid)
      .select('*')
      .single(),
  );
}

export async function updateSettings(client: StoodleyClient, patch: SettingsPatch): Promise<Profile> {
  const v = parseInput(settingsPatchSchema, patch);
  const uid = await currentUserId(client);
  return unwrap(await client.from('profiles').update(v).eq('id', uid).select('*').single());
}

const AVATAR_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

/**
 * Uploads avatars/{user_id}/{timestamp}.{ext} and stores the path on the profile.
 * Native apps read their file URI into an ArrayBuffer first (core has no platform APIs).
 */
export async function uploadAvatar(
  client: StoodleyClient,
  file: BinaryFile,
  contentType: keyof typeof AVATAR_TYPES | (string & {}) = file instanceof Blob && file.type ? file.type : 'image/jpeg',
): Promise<{ avatar_path: string }> {
  const ext = AVATAR_TYPES[contentType];
  if (!ext) throw new StoodleyError('validation', `Unsupported avatar type: ${contentType}`);
  if (binarySize(file) > MAX_AVATAR_BYTES) throw new StoodleyError('file_too_large', 'file_too_large');
  const uid = await currentUserId(client);
  const path = `${uid}/${Date.now()}.${ext}`;
  const up = await client.storage.from('avatars').upload(path, file, { contentType, upsert: false });
  if (up.error) throw new StoodleyError('upload_failed', up.error.message, { cause: up.error });
  check(await client.from('profiles').update({ avatar_path: path }).eq('id', uid));
  return { avatar_path: path };
}

export async function avatarSignedUrl(client: StoodleyClient, avatarPath: string, expiresInSeconds = 3600): Promise<string> {
  const { data, error } = await client.storage.from('avatars').createSignedUrl(avatarPath, expiresInSeconds);
  if (error) throw new StoodleyError('not_found', error.message, { cause: error });
  return data.signedUrl;
}

/* ---------- push tokens ---------- */

export async function registerPushToken(client: StoodleyClient, input: PushRegistration): Promise<void> {
  const v = parseInput(pushRegistrationSchema, input);
  check(
    await client.rpc('register_push_token', {
      p_token: v.token,
      p_platform: v.platform,
      p_device_name: v.device_name,
    }),
  );
}

/** Removes this device's token (sign out). */
export async function unregisterPushToken(client: StoodleyClient, token: string): Promise<void> {
  check(await client.from('push_tokens').delete().eq('token', token));
}
