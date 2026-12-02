'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Button, Card, Mascot, TextField, Wordmark } from '@/components';
import { useAuth } from '@/hooks/use-auth';

/** Email + password sign in / sign up (no web design exists; uses the shared components and brand). */
export function AuthForm({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const { signIn, signUp, signInWithProvider } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const signingUp = mode === 'sign-up';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (signingUp) {
        const { needsConfirmation } = await signUp({ fullName, email, password });
        if (needsConfirmation) {
          setNotice('Check your inbox to confirm your email, then sign in.');
          return;
        }
      } else await signIn({ email, password });
      router.replace('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-main px-4 py-12">
      <Card className="flex w-full max-w-[420px] flex-col gap-5 p-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <Wordmark size={40} />
          <h1 className="text-h1 text-heading">{signingUp ? 'Create your account' : 'Welcome back'}</h1>
          <p className="text-p text-body">{signingUp ? 'Turn your notes into flashcards, quizzes and podcasts.' : 'Sign in to keep studying.'}</p>
        </div>
        {notice ? (
          <div role="status" className="flex flex-col items-center gap-3 text-center">
            <Mascot size={72} />
            <p className="text-p text-text">{notice}</p>
            <Link href="/sign-in">Go to sign in</Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            {signingUp && <TextField label="Full name" autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />}
            <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <TextField label="Password" type="password" autoComplete={signingUp ? 'new-password' : 'current-password'} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} error={error} />
            <Button type="submit" loading={busy}>
              {signingUp ? 'Create account' : 'Sign in'}
            </Button>
            <div className="flex gap-3">
              <Button variant="secondary" className="flex-1" onClick={() => void signInWithProvider('apple').catch((e: Error) => setError(e.message))}>
                Apple
              </Button>
              <Button variant="secondary" className="flex-1" onClick={() => void signInWithProvider('google').catch((e: Error) => setError(e.message))}>
                Google
              </Button>
            </div>
            <p className="text-center text-sm text-body">
              {signingUp ? 'Already have an account? ' : 'New to Stoodley? '}
              <Link href={signingUp ? '/sign-in' : '/sign-up'}>{signingUp ? 'Sign in' : 'Create an account'}</Link>
            </p>
          </form>
        )}
      </Card>
    </div>
  );
}
