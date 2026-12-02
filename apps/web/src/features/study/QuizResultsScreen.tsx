'use client';

import { X } from 'lucide-react';
import { useParams, useSearchParams } from 'next/navigation';

import { ButtonLink, Card, ErrorState, IconLink, LoadingState, ProgressBar } from '@/components';
import { useQuery } from '@/hooks/use-query';

import { clock, ScoreRing, WrittenTestCard } from './parts';
import { demoQuizResults, loadQuizResults } from './quizData';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function QuizResultsScreen() {
  const { quizId } = useParams<{ quizId: string }>();
  const attemptId = useSearchParams().get('attempt');
  const res = useQuery(['quiz-results', quizId, attemptId], (c) => loadQuizResults(c, quizId, attemptId), { demo: demoQuizResults, enabled: !!quizId });

  const exit = (
    <IconLink href="/library" label="Back to library">
      <X size={20} aria-hidden />
    </IconLink>
  );
  const frame = (child: React.ReactNode) => (
    <div className="flex min-h-screen flex-col gap-6 px-[clamp(16px,4vw,56px)] pt-6 pb-12">
      {exit}
      {child}
    </div>
  );

  if (res.error && !res.data) return frame(<ErrorState message={res.error} onRetry={res.reload} />);
  if (res.loading || !res.data) return frame(<LoadingState label="Loading your results" />);

  const { quiz, result, previousBest } = res.data;
  const { attempt, by_topic, wrong } = result;
  const total = attempt.question_count ?? quiz.questions.length;
  const right = attempt.correct_count ?? 0;
  const percent = Math.round(attempt.score_percent ?? (total ? (right / total) * 100 : 0));
  const answered = by_topic.reduce((n, t) => n + t.total, 0);
  const subtitle = [quiz.courseName, 'Practice quiz', cap(quiz.set.difficulty ?? 'medium')].filter(Boolean).join(' · ');
  const quizHref = `/quiz/${quiz.set.id}`;

  return (
    <div className="flex min-h-screen flex-col gap-6 px-[clamp(16px,4vw,56px)] pt-6 pb-12">
      <header className="flex items-center gap-3">
        {exit}
        <div>
          <p className="text-sm font-bold">{subtitle}</p>
          <p className="text-[22px] leading-[1.2] font-extrabold text-heading">{quiz.set.title}</p>
        </div>
      </header>

      <div className="flex flex-wrap items-start gap-7">
        <div className="flex max-w-[880px] min-w-0 flex-[999_1_540px] flex-col gap-4">
          <Card className="flex flex-wrap items-center gap-6 p-[22px]">
            <ScoreRing percent={percent} size={120} />
            <div className="flex min-w-0 flex-1 basis-60 flex-col gap-2">
              <h1 className="text-h1 text-heading">{percent >= 80 ? 'Great work!' : percent >= 50 ? 'Nice effort!' : 'Keep practising'}</h1>
              <p className="text-p text-body">
                {`${right} of ${total} answered correctly${answered < total ? ` (${total - answered} unanswered)` : ''}${attempt.duration_seconds ? ` in ${clock(attempt.duration_seconds)}` : ''}.`}
              </p>
              {previousBest !== null && <p className="text-sm text-body">{`Your previous best on this quiz is ${Math.round(previousBest)}%.`}</p>}
              <div className="mt-2 flex flex-wrap gap-3">
                <ButtonLink href={quizHref}>Retake quiz</ButtonLink>
                <ButtonLink variant="secondary" href="/library">
                  Back to library
                </ButtonLink>
              </div>
            </div>
          </Card>

          {wrong.length > 0 && (
            <Card className="flex flex-col gap-4 p-[22px]">
              <h2 className="text-base font-extrabold text-text">Review wrong answers</h2>
              {wrong.map(({ question: q, answer }) => (
                <div key={answer.id} className="flex flex-col gap-1.5 border-t border-divider pt-4 first:border-0 first:pt-0">
                  <p className="text-[15px] font-bold text-heading">{q.prompt}</p>
                  <p className="text-sm text-danger">{`Your answer: ${answer.selected_index === null ? 'No answer (time ran out)' : (q.choices[answer.selected_index] ?? '')}`}</p>
                  <p className="text-sm font-bold text-green-deep">{`Correct answer: ${q.choices[q.correct_index]}`}</p>
                  {q.explanation && <p className="text-sm text-body">{q.explanation}</p>}
                </div>
              ))}
            </Card>
          )}
        </div>

        <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          <Card className="flex flex-col gap-3.5 p-[22px]">
            <h2 className="text-base font-extrabold text-text">By topic</h2>
            {by_topic.map((t) => {
              const name = t.name ?? 'Other';
              return (
                <div key={t.topic_id ?? 'other'} className="flex flex-col gap-1.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-bold text-text">{name}</span>
                    <span>{`${t.correct}/${t.total}`}</span>
                  </div>
                  <ProgressBar value={t.total ? t.correct / t.total : 0} label={name} fillClass="bg-success" />
                </div>
              );
            })}
          </Card>
          <WrittenTestCard />
        </aside>
      </div>
    </div>
  );
}
