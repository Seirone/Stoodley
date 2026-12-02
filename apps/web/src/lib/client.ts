import type { StoodleyClient } from '@stoodley/core';

import { supabase } from './supabase';

/** The typed client every @stoodley/core query takes: `listCourses(client)`. */
export const client: StoodleyClient = supabase;

/** fetch() to this app's /api routes with the signed-in user's bearer token. Throws on non-2xx with the server message. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);
  if (data.session) headers.set('authorization', `Bearer ${data.session.access_token}`);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.clone().json()) as { error?: string; message?: string };
      message = body.message ?? body.error ?? message;
    } catch {}
    throw new Error(message);
  }
  return res;
}
