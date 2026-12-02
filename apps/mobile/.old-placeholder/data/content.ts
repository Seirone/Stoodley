import type { Badge, Deck, Student, Task } from '@/data/types';

/** Built-in study decks (static content shipped with the app). */
export const DECKS: Deck[] = [
  {
    id: 'd1', title: 'Fractions basics', subject: 'Math',
    cards: [
      { q: 'What is 1/2 + 1/4?', a: '3/4' },
      { q: 'Simplify 6/8', a: '3/4' },
      { q: 'What is 2/3 of 9?', a: '6' },
      { q: 'Which is bigger: 3/5 or 2/3?', a: '2/3' },
      { q: 'Convert 0.25 to a fraction', a: '1/4' },
    ],
  },
  {
    id: 'd2', title: 'Plant cells', subject: 'Science',
    cards: [
      { q: 'Where does photosynthesis happen?', a: 'Chloroplasts' },
      { q: 'What gives a plant cell its shape?', a: 'The cell wall' },
      { q: 'What controls the cell?', a: 'The nucleus' },
      { q: 'What stores water in a plant cell?', a: 'The vacuole' },
    ],
  },
  {
    id: 'd3', title: 'Parts of speech', subject: 'English',
    cards: [
      { q: 'A word that describes a noun', a: 'Adjective' },
      { q: 'A word that shows action', a: 'Verb' },
      { q: 'A word that replaces a noun', a: 'Pronoun' },
      { q: 'A word that describes a verb', a: 'Adverb' },
    ],
  },
];

const DAY = 24 * 60 * 60 * 1000;

/** Badges are worked out from the student's real activity. */
export function badgesFor(student: Student | undefined, tasks: Task[]): Badge[] {
  const mine = student ? tasks.filter((t) => t.studentId === student.id) : [];
  const early = mine.some((t) => t.done && t.completedAt && new Date(t.due).getTime() - new Date(t.completedAt).getTime() >= 3 * DAY);
  return [
    { id: 'b1', name: 'First Steps', icon: 'footsteps', description: 'Finish your first task', earned: mine.some((t) => t.done) },
    { id: 'b2', name: 'On Fire', icon: 'flame', description: 'Reach a 5-day streak', earned: (student?.streak ?? 0) >= 5 },
    { id: 'b3', name: 'Card Shark', icon: 'albums', description: 'Review 50 flashcards', earned: (student?.cardsReviewed ?? 0) >= 50 },
    { id: 'b4', name: 'Focus Pro', icon: 'timer', description: 'Complete 10 focus sessions', earned: (student?.sessionCount ?? 0) >= 10 },
    { id: 'b5', name: 'Quiz Whiz', icon: 'trophy', description: 'Get 100% on a quiz', earned: !!student?.perfectQuiz },
    { id: 'b6', name: 'Early Bird', icon: 'sunny', description: 'Finish a task 3 days early', earned: early },
  ];
}
