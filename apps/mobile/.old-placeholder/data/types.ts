export type Role = 'student';
export type Subject = 'Math' | 'Science' | 'English' | 'History' | 'Art';
export const SUBJECTS: Subject[] = ['Math', 'Science', 'English', 'History', 'Art'];

export type Settings = { notifications: boolean; dailyReminder: boolean; sounds: boolean };

export type Profile = {
  id: string;
  role: Role;
  name: string;
  grade: string | null;
  xp: number;
  streak: number;
  cardsReviewed: number;
  perfectQuiz: boolean;
  inviteCode: string;
  settings: Settings;
};

export type Student = Profile & {
  /** Minutes studied, Monday → Sunday of this week */
  studyMinutes: number[];
  sessionCount: number;
};

export type Task = {
  id: string;
  studentId: string;
  title: string;
  subject: Subject;
  due: string;
  done: boolean;
  completedAt: string | null;
  source: 'teacher' | 'self';
  assignmentId: string | null;
};

export type ClassRoom = {
  id: string;
  teacherId: string;
  teacherName: string;
  name: string;
  subject: Subject;
  joinCode: string;
  studentIds: string[];
};

export type Assignment = {
  id: string;
  classId: string;
  title: string;
  subject: Subject;
  description: string;
  due: string;
  points: number;
};

export type Submission = {
  id: string;
  assignmentId: string;
  studentId: string;
  status: 'submitted' | 'graded' | 'missing';
  score: number | null;
  feedback: string | null;
};

export type Announcement = { id: string; classId: string; title: string; body: string; date: string };

export type Notification = {
  id: string;
  kind: 'due' | 'grade' | 'announcement' | 'streak';
  text: string;
  date: string;
  read: boolean;
};

export type Card = { q: string; a: string };
export type Deck = { id: string; title: string; subject: Subject; cards: Card[] };

export type Badge = { id: string; name: string; icon: string; description: string; earned: boolean };
