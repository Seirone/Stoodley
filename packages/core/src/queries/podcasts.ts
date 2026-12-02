import type { StoodleyClient } from '../client';
import { StoodleyError } from '../errors';
import type { Podcast } from '../types';
import { check, unwrap } from './_util';

/** The podcast row plus a signed audio URL (null until the worker has produced the audio). */
export async function getPodcast(
  client: StoodleyClient,
  setId: string,
  signedUrlSeconds = 3600,
): Promise<Podcast & { audioUrl: string | null }> {
  const row = unwrap(await client.from('podcasts').select('*').eq('study_set_id', setId).single()) as unknown as Podcast;
  let audioUrl: string | null = null;
  if (row.audio_path) {
    const { data, error } = await client.storage.from('podcast-audio').createSignedUrl(row.audio_path, signedUrlSeconds);
    if (error) throw new StoodleyError('not_found', error.message, { cause: error });
    audioUrl = data.signedUrl;
  }
  return { ...row, audioUrl };
}

/** Save playback position. Callers should throttle (e.g. every 5-10 s and on pause). */
export async function savePodcastPosition(client: StoodleyClient, setId: string, seconds: number): Promise<void> {
  check(
    await client
      .from('podcasts')
      .update({ playback_position_seconds: Math.max(0, Math.round(seconds * 100) / 100), last_played_at: new Date().toISOString() })
      .eq('study_set_id', setId),
  );
}
