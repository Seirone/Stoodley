/**
 * App data store backed by Supabase.
 *
 * - Auth: email + password via Supabase Auth; the session is persisted on device.
 * - Data: every table is read with the signed-in user's permissions (Row Level
 *   Security in supabase/schema.sql decides what each role can see).
 * - Sync: a realtime subscription reloads data whenever any visible row changes,
 *   so edits on one device show up on the others within a second or two.
 */
import type { Session } from '@supabase/supabase-js';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import type {
  Announcement, Assignment, ClassRoom, Notification, Profile, Role, Settings, Student, Subject, Submission, Task,
} from '@/data/types';
import { friendlyError, isSupabaseConfigured, supabase } from '@/lib/supabase';

type Data = {
  profiles: Profile[];
  students: Student[];
  tasks: Task[];
  classes: ClassRoom[];
  assignments: Assignment[];
  submissions: Submission[];
  announcements: Announcement[];
  notifications: Notification[];
  /** Students linked to the signed-in parent */
  childIds: string[];
};

const EMPTY: Data = {
  profiles: [], students: [], tasks: [], classes: [], assignments: [], submissions: [], announcements: [], notifications: [], childIds: [],
};

/* ---------- row mappers (snake_case → camelCase) ---------- */

const toProfile = (r: any): Profile => ({
  id: r.id, role: r.role, name: r.full_name || 'New user', grade: r.grade, xp: r.xp, streak: r.streak,
  cardsReviewed: r.cards_reviewed, perfectQuiz: r.perfect_quiz, inviteCode: r.invite_code, settings: r.settings,
});
const toTask = (r: any): Task => ({
  id: r.id, studentId: r.student_id, title: r.title, subject: r.subject, due: r.due, done: r.done,
  completedAt: r.completed_at, source: r.source, assignmentId: r.assignment_id,
});
const toAssignment = (r: any): Assignment => ({
  id: r.id, classId: r.class_id, title: r.title, subject: r.subject, description: r.description, due: r.due, points: r.points,
});
const toSubmission = (r: any): Submission => ({
  id: r.id, assignmentId: r.assignment_id, studentId: r.student_id, status: r.status, score: r.score, feedback: r.feedback,
});
const toAnnouncement = (r: any): Announcement => ({ id: r.id, classId: r.class_id, title: r.title, body: r.body, date: r.created_at });
const toNotification = (r: any): Notification => ({ id: r.id, kind: r.kind, text: r.text, date: r.created_at, read: r.read });

function mondayStart() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

async function must<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return (data ?? []) as T;
}

async function loadAll(userId: string): Promise<Data> {
  const [profiles, classes, members, links, assignments, tasks, submissions, announcements, notifications, sessions] = await Promise.all([
    must(supabase.from('profiles').select('*')),
    must(supabase.from('classes').select('*').order('created_at')),
    must(supabase.from('class_members').select('*')),
    must(supabase.from('parent_links').select('*')),
    must(supabase.from('assignments').select('*').order('due', { ascending: false })),
    must(supabase.from('tasks').select('*').order('due')),
    must(supabase.from('submissions').select('*')),
    must(supabase.from('announcements').select('*').order('created_at', { ascending: false })),
    must(supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(50)),
    must(supabase.from('study_sessions').select('student_id, minutes, created_at')),
  ]);

  const allProfiles = profiles.map(toProfile);
  const monday = mondayStart().getTime();
  const students: Student[] = allProfiles
    .filter((p) => p.role === 'student')
    .map((p) => {
      const mine = sessions.filter((s) => s.student_id === p.id);
      const week = [0, 0, 0, 0, 0, 0, 0];
      for (const s of mine) {
        const t = new Date(s.created_at);
        if (t.getTime() >= monday) week[(t.getDay() + 6) % 7] += s.minutes;
      }
      return { ...p, studyMinutes: week, sessionCount: mine.length };
    });

  return {
    profiles: allProfiles,
    students,
    classes: classes.map((c) => ({
      id: c.id, teacherId: c.teacher_id, name: c.name, subject: c.subject as Subject, joinCode: c.join_code,
      teacherName: allProfiles.find((p) => p.id === c.teacher_id)?.name ?? 'Teacher',
      studentIds: members.filter((m) => m.class_id === c.id).map((m) => m.student_id),
    })),
    childIds: links.filter((l) => l.parent_id === userId).map((l) => l.student_id),
    assignments: assignments.map(toAssignment),
    tasks: tasks.map(toTask),
    submissions: submissions.map(toSubmission),
    announcements: announcements.map(toAnnouncement),
    notifications: notifications.map(toNotification),
  };
}

/* ---------- context ---------- */

export type SignUpInput = { email: string; password: string; name: string; role: Role; grade?: string };

function useStoreValue() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [store, setStore] = useState<{ owner: string | null; data: Data }>({ owner: null, data: EMPTY });
  const userId = session?.user.id;
  // Data always belongs to whoever is signed in; anything loaded for a previous user is ignored.
  const loaded = !!userId && store.owner === userId;
  const data = loaded ? store.data : EMPTY;
  const setData = useCallback((fn: (d: Data) => Data) => setStore((s) => ({ ...s, data: fn(s.data) })), []);

  // Auth session
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    supabase.auth.getSession().then(({ data: d }) => {
      setSession(d.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const reload = useCallback(async () => {
    if (!userId) return;
    try {
      const fresh = await loadAll(userId);
      setStore({ owner: userId, data: fresh });
    } catch (e) {
      console.warn('[stoodley] load failed', friendlyError(e));
      setStore((s) => (s.owner === userId ? s : { owner: userId, data: EMPTY }));
    }
  }, [userId]);

  // Initial load + realtime sync, debounced so a burst of trigger writes = one reload
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!userId) return;
    // Load once the realtime channel is connected, so no change can slip in between.
    const channel = supabase
      .channel(`sync-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public' }, () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(reload, 250);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reload();
      });
    return () => {
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [userId, reload]);

  const profile = data.profiles.find((p) => p.id === userId) ?? null;
  const role = profile?.role ?? null;

  /** Runs a write, then reloads so the UI reflects server-side triggers immediately. */
  const run = useCallback(
    async (p: PromiseLike<{ error: unknown }>) => {
      const { error } = await p;
      if (error) throw new Error(friendlyError(error));
      await reload();
    },
    [reload]
  );

  const actions = useMemo(
    () => ({
      async signIn(email: string, password: string) {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw new Error(friendlyError(error));
      },
      /** Returns true if the user must confirm their email before signing in. */
      async signUp({ email, password, name, role: r, grade }: SignUpInput) {
        const { data: d, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim(), role: r, grade: grade?.trim() ?? '' } },
        });
        if (error) throw new Error(friendlyError(error));
        return !d.session;
      },
      async signOut() {
        await supabase.auth.signOut();
      },

      async toggleTask(id: string) {
        const t = data.tasks.find((x) => x.id === id);
        if (!t) return;
        // Optimistic update so the checkbox feels instant.
        setData((d) => ({ ...d, tasks: d.tasks.map((x) => (x.id === id ? { ...x, done: !x.done } : x)) }));
        await run(supabase.from('tasks').update({ done: !t.done }).eq('id', id));
      },
      addTask: (title: string, subject: Subject, due: string) =>
        run(supabase.from('tasks').insert({ student_id: userId, title, subject, due, source: 'self' })),
      deleteTask: (id: string) => run(supabase.from('tasks').delete().eq('id', id)),

      logStudy: (minutes: number) => run(supabase.from('study_sessions').insert({ student_id: userId, minutes })),
      reviewCards: (count: number) => run(supabase.rpc('record_review', { card_count: count })),
      perfectQuiz: () => run(supabase.rpc('record_perfect_quiz')),


      markAllRead: () => run(supabase.from('notifications').update({ read: true }).eq('user_id', userId).eq('read', false)),
      async setSetting(key: keyof Settings, value: boolean) {
        if (!profile) return;
        const settings = { ...profile.settings, [key]: value };
        setData((d) => ({ ...d, profiles: d.profiles.map((p) => (p.id === userId ? { ...p, settings } : p)) }));
        await run(supabase.from('profiles').update({ settings }).eq('id', userId));
      },
    }),
    [data, userId, profile, run, setData]
  );

  return {
    configured: isSupabaseConfigured,
    ready: authReady && (!session || loaded),
    session,
    profile,
    role,
    ...data,
    actions,
    reload,
  };
}

type Store = ReturnType<typeof useStoreValue>;
const Ctx = createContext<Store | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue();
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}

/** The signed-in student (with study stats). Only valid on student screens. */
export function useMe(): Student {
  const { students, profile } = useApp();
  return (
    students.find((s) => s.id === profile?.id) ??
    ({ ...(profile as Profile), studyMinutes: [0, 0, 0, 0, 0, 0, 0], sessionCount: 0 } as Student)
  );
}

/** Runs an async action and reports a friendly error message. */
export function useAsyncAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exec = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(friendlyError(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, exec, setError };
}
