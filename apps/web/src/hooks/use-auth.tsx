'use client';

import { getProfile, type Profile } from '@stoodley/core';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { client } from '@/lib/client';
import { DEMO_USER, demoProfile, demoResolve, isDemo } from '@/lib/demo';
import { friendlyError, supabase } from '@/lib/supabase';

/**
 * loading    session or profile still being read
 * signedOut  no session
 * ready      signed in (web has no onboarding screens; a profile without onboarded_at still gets the app)
 * error      profile could not be loaded (call retry)
 */
export type AuthStatus = 'loading' | 'signedOut' | 'ready' | 'error';

export interface AuthUser {
  id: string;
  email: string | null;
  fullName: string | null;
}

export interface AuthValue {
  status: AuthStatus;
  session: Session | null;
  user: AuthUser | null;
  profile: Profile | null;
  /** Message for status 'error'. */
  error: string | null;
  /** All actions throw a user-readable Error. needsConfirmation: the email must be confirmed before a session starts. */
  signUp: (input: { fullName: string; email: string; password: string }) => Promise<{ needsConfirmation: boolean }>;
  signIn: (input: { email: string; password: string }) => Promise<void>;
  signInWithProvider: (provider: 'apple' | 'google') => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  retry: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

interface ProfileState {
  userId: string | null;
  profile: Profile | null;
  error: string | null;
}

function fail(e: unknown): never {
  throw new Error(friendlyError(e));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(isDemo);
  const [profileState, setProfileState] = useState<ProfileState>({ userId: null, profile: null, error: null });
  const [attempt, setAttempt] = useState(0);
  // Demo mode: in-memory fake auth that starts signed in, so every route opens directly.
  const [demoSignedIn, setDemoSignedIn] = useState(true);

  useEffect(() => {
    if (isDemo) return;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        setSessionLoaded(true);
      })
      .catch(() => active && setSessionLoaded(true));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (isDemo || !userId) return;
    let active = true;
    getProfile(client)
      .then((profile) => active && setProfileState({ userId, profile, error: null }))
      .catch((e) => active && setProfileState({ userId, profile: null, error: friendlyError(e) }));
    return () => {
      active = false;
    };
  }, [userId, attempt]);

  const refreshProfile = useCallback(async () => {
    if (isDemo) return;
    try {
      const profile = await getProfile(client);
      setProfileState({ userId: profile.id, profile, error: null });
    } catch (e) {
      fail(e);
    }
  }, []);

  const signUp = useCallback<AuthValue['signUp']>(async ({ fullName, email, password }) => {
    if (isDemo) {
      await demoResolve(null, 400);
      setDemoSignedIn(true);
      return { needsConfirmation: false };
    }
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: fullName.trim() } } });
    if (error) fail(error);
    return { needsConfirmation: !data.session };
  }, []);

  const signIn = useCallback<AuthValue['signIn']>(async ({ email, password }) => {
    if (isDemo) {
      await demoResolve(null, 400);
      setDemoSignedIn(true);
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) fail(error);
  }, []);

  const signInWithProvider = useCallback<AuthValue['signInWithProvider']>(async (provider) => {
    if (isDemo) {
      await demoResolve(null, 400);
      setDemoSignedIn(true);
      return;
    }
    // TODO(oauth): enable Apple and Google in Supabase and allow-list `${origin}/` as a redirect URL.
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin } });
    if (error) fail(error);
  }, []);

  const resetPassword = useCallback<AuthValue['resetPassword']>(async (email) => {
    if (isDemo) {
      await demoResolve(null, 300);
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    if (error) fail(error);
  }, []);

  const signOut = useCallback(async () => {
    if (isDemo) {
      setDemoSignedIn(false);
      return;
    }
    await supabase.auth.signOut();
    setProfileState({ userId: null, profile: null, error: null });
  }, []);

  const retry = useCallback(() => {
    setProfileState({ userId: null, profile: null, error: null });
    setAttempt((n) => n + 1);
  }, []);

  const value = useMemo<AuthValue>(() => {
    let status: AuthStatus;
    let user: AuthUser | null;
    let profile: Profile | null;
    let error: string | null = null;
    if (isDemo) {
      user = demoSignedIn ? { id: DEMO_USER.id, email: DEMO_USER.email, fullName: DEMO_USER.full_name } : null;
      profile = demoSignedIn ? demoProfile : null;
      status = demoSignedIn ? 'ready' : 'signedOut';
    } else {
      user = session ? { id: session.user.id, email: session.user.email ?? null, fullName: (session.user.user_metadata?.full_name as string | undefined) ?? null } : null;
      profile = profileState.userId === userId ? profileState.profile : null;
      if (!sessionLoaded) status = 'loading';
      else if (!session) status = 'signedOut';
      else if (profileState.userId !== userId) status = 'loading';
      else if (profileState.error) {
        status = 'error';
        error = profileState.error;
      } else status = 'ready';
    }
    return { status, session, user, profile, error, signUp, signIn, signInWithProvider, resetPassword, signOut, refreshProfile, retry };
  }, [demoSignedIn, session, sessionLoaded, profileState, userId, signUp, signIn, signInWithProvider, resetPassword, signOut, refreshProfile, retry]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Auth session, profile and actions. Must be under <AuthProvider> (the root layout provides it). */
export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** First name for greetings ("Maya"), falling back to a friendly default. */
export function useFirstName(): string {
  const { profile, user } = useAuth();
  const full = profile?.full_name ?? user?.fullName ?? '';
  return full.trim().split(/\s+/)[0] || 'there';
}

/** Initials for avatars ("MR"). */
export function useInitials(): string {
  const { profile, user } = useAuth();
  const full = (profile?.full_name ?? user?.fullName ?? '').trim();
  const parts = full.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1]![0] : '')).toUpperCase() || 'S';
}
