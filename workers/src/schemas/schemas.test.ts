import { describe, expect, it } from 'vitest';
import { outputFormatFor } from '../lib/claude';
import type { SourceMaterial } from '../lib/sources';
import {
  gradingOutputSchema,
  studyOutputEnvelopeSchema,
  toFlashcardDrafts,
  toGradeResult,
  toLessonPartDrafts,
  toNotesContent,
  toPodcastLines,
  toQuizQuestionDrafts,
  toTestQuestionDrafts,
  toTopicNames,
} from './index';

const materials: SourceMaterial[] = [
  { id: 'pdf-id', ref: 'M1', title: 'Lecture 10 slides', kind: 'slides', pageCount: 20, durationSeconds: null, chunks: [], bookmarks: [], omittedChunks: 0 },
  { id: 'rec-id', ref: 'M2', title: 'Lecture 14 audio', kind: 'audio', pageCount: null, durationSeconds: 3000, chunks: [], bookmarks: [], omittedChunks: 0 },
];

/** Walk a JSON schema and collect grammar-relevant facts (structured outputs limits). */
function audit(schema: unknown) {
  let unions = 0;
  let optional = 0;
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as Record<string, unknown>;
    if (Array.isArray(n.anyOf) || Array.isArray(n.type)) unions++;
    if (n.type === 'object' && n.properties) {
      const req = new Set((n.required as string[]) ?? []);
      optional += Object.keys(n.properties as object).filter((k) => !req.has(k)).length;
      if (n.additionalProperties !== false) throw new Error('object without additionalProperties:false');
    }
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) v.forEach(visit);
      else visit(v);
    }
  };
  visit(schema);
  return { unions, optional };
}

describe('shared study-output envelope', () => {
  it('stays inside the structured-output grammar limits (no optional params, few unions)', () => {
    const { schema } = outputFormatFor(studyOutputEnvelopeSchema);
    const { unions, optional } = audit(schema);
    expect(optional).toBe(0);
    expect(unions).toBeLessThanOrEqual(4);
    expect(JSON.stringify(schema)).not.toContain('oneOf');
  });

  it('grading schema has no optional params either', () => {
    expect(audit(outputFormatFor(gradingOutputSchema).schema).optional).toBe(0);
  });
});

describe('normalizers', () => {
  it('notes: resolves page/seconds, drops empty sections and empty exam hints', () => {
    const { content, itemCount } = toNotesContent(
      {
        kind: 'notes',
        summary: ' Summary ',
        key_points: ['a', ' '],
        sections: [
          { title: 'Chain rule', body: 'Outer times inner.', source: { material: 'M1', page: 8, seconds: -1 }, exam_hint: '' },
          { title: 'Ladder', body: 'x² + y² = 100', source: { material: 'M2', page: 0, seconds: 1704 }, exam_hint: 'On the exam' },
          { title: '', body: 'orphan', source: { material: 'M1', page: 1, seconds: -1 }, exam_hint: '' },
        ],
        key_terms: [{ term: 'Derivative', definition: 'Rate of change.' }],
      },
      materials,
    );
    expect(itemCount).toBe(2);
    expect(content.summary).toBe('Summary');
    expect(content.key_points).toEqual(['a']);
    expect(content.sections[0]).toEqual({ title: 'Chain rule', body: 'Outer times inner.', page: 8 });
    expect(content.sections[1]).toEqual({ title: 'Ladder', body: 'x² + y² = 100', start_seconds: 1704, exam_hint: 'On the exam' });
  });

  it('flashcards: dedupes fronts, nulls empty extras, caps the count', () => {
    const card = (front: string) => ({ front, back: 'b', explanation: '', memory_tip: 'Spend 2, earn 4.', topic: 'Glycolysis' });
    const drafts = toFlashcardDrafts({ kind: 'flashcards', cards: [card('Q1'), card('q1'), card('Q2'), card('Q3')] }, 2);
    expect(drafts.map((d) => d.front)).toEqual(['Q1', 'Q2']);
    expect(drafts[0]).toMatchObject({ position: 0, explanation: null, memory_tip: 'Spend 2, earn 4.' });
  });

  it('quiz: drops questions with a bad answer index or duplicate choices; builds the source label', () => {
    const q = (correct_index: number, choices = ['A. cos(3x²)', '6x · cos(3x²)', '3x² · cos(3x²)', '−6x · sin(3x²)']) => ({
      prompt: 'd/dx sin(3x²)?',
      choices,
      correct_index,
      explanation: 'Chain rule.',
      topic: 'Chain rule',
      source: { material: 'M1', page: 8, seconds: -1 },
    });
    const drafts = toQuizQuestionDrafts({ kind: 'quiz', questions: [q(1), q(4), q(0, ['x', 'x', 'y', 'z'])] }, materials, 10);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ correct_index: 1, source_material_id: 'pdf-id', source_page: 8, source_label: 'Lecture 10 slides, slide 8' });
    expect(drafts[0]!.choices[0]).toBe('cos(3x²)');
  });

  it('written test: clamps points and rescales the rubric to them', () => {
    const [d] = toTestQuestionDrafts(
      {
        kind: 'written_test',
        questions: [{ prompt: 'Why does the ETC stop without O2?', points: 10, hint: '', model_answer: 'O2 is the final acceptor.', rubric: [{ point: 'Final acceptor', points: 3 }, { point: 'Gradient collapses', points: 3 }], topic: 'ETC' }],
      },
      5,
    );
    expect(d!.rubric.key_points.reduce((n, p) => n + p.points, 0)).toBe(10);
    expect(d!.hint).toBeNull();
  });

  it('lesson: keeps valid blocks, pads flow connectors, validates the quick check', () => {
    const [p] = toLessonPartDrafts({
      kind: 'lesson',
      parts: [
        {
          title: 'The multi-store model',
          subtitle: 'Atkinson & Shiffrin',
          est_minutes: 15,
          topic: 'Memory models',
          blocks: [
            { type: 'paragraph', text: 'Memory moves through **three stores**.' },
            { type: 'flow', steps: [{ label: 'Sensory', caption: '< 1 sec' }, { label: 'Short-term', caption: '~20 sec' }, { label: 'Long-term', caption: 'unlimited' }], connectors: ['attention'] },
            { type: 'bullets', items: [] },
          ],
          exam_tip: '',
          quick_check: { question: 'What moves info from STM to LTM?', options: ['Rehearsal', 'Sensory input'], answer_index: 0 },
        },
      ],
    });
    expect(p!.content.blocks).toHaveLength(2);
    expect(p!.content.blocks[1]).toMatchObject({ type: 'flow', connectors: ['attention', ''] });
    expect(p!.content.quick_check?.answer_index).toBe(0);
    expect(p!.content.exam_tip).toBeUndefined();
  });

  it('podcast: normalises speakers, strips stage directions, merges same-speaker lines', () => {
    const lines = toPodcastLines({ kind: 'podcast', title: 't', lines: [{ speaker: 1, text: '[laughs] So glycolysis...' }, { speaker: 1, text: 'gives two ATP.' }, { speaker: 7, text: '' }, { speaker: 2, text: '**Wait**, where?' }] });
    expect(lines).toEqual([
      { speaker: 1, text: 'So glycolysis... gives two ATP.' },
      { speaker: 2, text: 'Wait , where?' },
    ]);
  });

  it('grading: clamps and rounds the score', () => {
    const base = { summary: 'Strong answer!', detail: '', got_right: ['O2 is the final acceptor.'], missed: [], model_answer: '' };
    expect(toGradeResult({ ...base, score: 8.3 }, 10, 'model').score).toBe(8.5);
    expect(toGradeResult({ ...base, score: 14 }, 10, 'model').score).toBe(10);
    const r = toGradeResult({ ...base, score: -1 }, 10, 'model');
    expect(r.score).toBe(0);
    expect(r.feedback.model_answer).toBe('model');
    expect(r.feedback.detail).toBeUndefined();
  });

  it('topics: dedupes case-insensitively and caps', () => {
    expect(toTopicNames({ topics: [{ name: 'Glycolysis' }, { name: 'glycolysis' }, { name: ' Krebs  Cycle ' }] })).toEqual(['Glycolysis', 'Krebs Cycle']);
  });
});
