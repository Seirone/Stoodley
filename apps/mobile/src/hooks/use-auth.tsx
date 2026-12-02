import { completeOnboarding as completeOnboardingQuery, getProfile, type OnboardingInput, type Profile } from '@stoodley/core';
import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { client } from '@/lib/client';
import { DEMO_USER, demoProfile, demoResolve, isDemo } from '@/lib/demo';
import { unregisterForPush } from '@/lib/push';
import { friendlyError, supabase } from '@/lib/supabase';

WebBrowser.maybeCompleteAuthSession();

/**
 * loading          session or profile still being read (keep the splash up)
 * signedOut        no session
 * needsOnboarding  signed in, profile.onboarded_at is null
 * ready            signed in and onboarded
 * error            profile could not be loaded (call retry)
 */
export type AuthStatus = 'loading' | 'signedOut' | 'needsOnboarding' | 'ready' | 'error';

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
  /** All actions throw a user-readable Error (message already passed through friendlyError). */
  /** needsConfirmation: the account exists but the email must be confirmed before a session starts. */
  signUp: (input: { fullName: string; email: string; password: string }) => Promise<{ needsConfirmation: boolean }>;
  signIn: (input: { email: string; password: string }) => Promise<void>;
  signInWithProvider: (provider: 'apple' | 'google') => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  completeOnboarding: (input: OnboardingInput) => Promise<void>;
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
  // Demo mode: in-memory fake auth.
  const [demoSignedIn, setDemoSignedIn] = useState(false);
  const [demoOnboarded, setDemoOnboarded] = useState(false);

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
      .catch(() => {
        if (active) setSessionLoaded(true);
      });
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
      setDemoOnboarded(true);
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
    // TODO(oauth): enable the Apple and Google providers in Supabase and add the app scheme redirect URL
    // (stoodley://auth-callback) to the allow list. Native Apple/Google sign-in SDKs can replace this later.
    const redirectTo = Linking.createURL('auth-callback');
    const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true } });
    if (error || !data.url) fail(error ?? new Error('Could not start sign in.'));
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success') return;
    const url = new URL(result.url.replace('#', result.url.includes('?') ? '&' : '?'));
    const code = url.searchParams.get('code');
    const accessToken = url.searchParams.get('access_token');
    const refreshToken = url.searchParams.get('refresh_token');
    if (code) {
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) fail(exchangeError);
    } else if (accessToken && refreshToken) {
      const { error: sessionError } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      if (sessionError) fail(sessionError);
    }
  }, []);

  const resetPassword = useCallback<AuthValue['resetPassword']>(async (email) => {
    if (isDemo) {
      await demoResolve(null, 300);
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    if (error) fail(error);
  }, []);

  const signOut = useCallback(async () => {
    if (isDemo) {
      setDemoSignedIn(false);
      setDemoOnboarded(false);
      return;
    }
    await unregisterForPush(); // while the session can still delete this device's token
    await supabase.auth.signOut();
    setProfileState({ userId: null, profile: null, error: null });
  }, []);

  const completeOnboarding = useCallback<AuthValue['completeOnboarding']>(async (input) => {
    if (isDemo) {
      await demoResolve(null, 500);
      setDemoOnboarded(true);
      return;
    }
    try {
      const profile = await completeOnboardingQuery(client, input);
      setProfileState({ userId: profile.id, profile, error: null });
    } catch (e) {
      fail(e);
    }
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
      profile = demoSignedIn ? { ...demoProfile, onboarded_at: demoOnboarded ? demoProfile.onboarded_at : null } : null;
      status = !demoSignedIn ? 'signedOut' : demoOnboarded ? 'ready' : 'needsOnboarding';
    } else {
      user = session ? { id: session.user.id, email: session.user.email ?? null, fullName: (session.user.user_metadata?.full_name as string | undefined) ?? null } : null;
      profile = profileState.userId === userId ? profileState.profile : null;
      if (!sessionLoaded) status = 'loading';
      else if (!session) status = 'signedOut';
      else if (profileState.userId !== userId) status = 'loading';
      else if (profileState.error) {
        status = 'error';
        error = profileState.error;
      } else status = profile?.onboarded_at ? 'ready' : 'needsOnboarding';
    }
    return { status, session, user, profile, error, signUp, signIn, signInWithProvider, resetPassword, signOut, completeOnboarding, refreshProfile, retry };
  }, [demoSignedIn, demoOnboarded, session, sessionLoaded, profileState, userId, signUp, signIn, signInWithProvider, resetPassword, signOut, completeOnboarding, refreshProfile, retry]);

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
