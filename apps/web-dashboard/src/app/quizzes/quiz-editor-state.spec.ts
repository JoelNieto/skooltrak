import type { QuizDetail } from '@/api-client-dashboard';
import { QUIZ_LIMITS } from '@/shared';
import {
  addOption,
  applyIds,
  blankQuestion,
  blankQuiz,
  changeType,
  cutTitle,
  duplicateQuestion,
  fromDetail,
  hasContent,
  markCorrect,
  moveOption,
  moveQuestion,
  plainText,
  QuestionDraft,
  QuizDraftState,
  removeOption,
  removeQuestion,
  savedIds,
  snapshot,
  toPaper,
  toPayload,
  totalPoints,
  updateQuestion,
  withKey,
} from './quiz-editor-state';

const texts = (q: QuestionDraft) => q.options.map((o) => o.option);
const correct = (q: QuestionDraft) => q.options.map((o) => o.isCorrect);
const written = (): QuestionDraft => {
  const q = blankQuestion();
  return { ...q, options: ['A', 'B', 'C'].map((option, i) => ({ ...q.options[0], key: `o${i}`, option })) };
};

const detail: QuizDetail = {
  id: 'q1',
  title: 'Fracciones',
  details: '<p>Repaso</p>',
  course: { id: 'c1', name: 'Mate' },
  timeLimitMinutes: null,
  oneAtATime: false,
  showAnswers: true,
  oneAtATime: false,
  showAnswers: true,
  timezone: 'America/Panama',
  started: false,
  groups: [],
  state: 'DRAFT',
  updatedAt: '2026-12-30T00:00:00Z',
  questions: [
    {
      id: 'p1',
      type: 'SINGLE_CHOICE',
      question: '<p>¿Cuánto?</p>',
      points: 2,
      options: [
        { id: 'o1', option: 'Uno', isCorrect: true },
        { id: 'o2', option: 'Dos', isCorrect: false },
      ],
    },
  ],
};

describe('quiz editor state @FR-ACA-004.2 @FR-ACA-004.3', () => {
  it('starts with one single choice question of 1 point and two empty options', () => {
    const [question, ...rest] = blankQuiz().questions;
    expect(rest).toEqual([]);
    expect(question).toMatchObject({ type: 'SINGLE_CHOICE', points: 1, question: '', id: '' });
    expect(texts(question)).toEqual(['', '']);
  });

  it('adds up to 10 options and removes by key', () => {
    let question = blankQuestion();
    for (let i = 0; i < 20; i++) question = addOption(question);
    expect(question.options).toHaveLength(QUIZ_LIMITS.options);
    const { key } = question.options[0];
    expect(removeOption(question, key).options.map((o) => o.key)).not.toContain(key);
  });

  it('moves the mark in single choice and sets several in multiple choice', () => {
    const single = markCorrect(markCorrect(written(), 'o0', true), 'o2', true);
    expect(correct(single)).toEqual([false, false, true]);

    let many = changeType(written(), 'MULTIPLE_CHOICE');
    many = markCorrect(markCorrect(many, 'o0', true), 'o2', true);
    expect(correct(many)).toEqual([true, false, true]);
    expect(correct(markCorrect(many, 'o0', false))).toEqual([false, false, true]);
  });

  it('keeps the options between single and multiple, and only the first correct one going back', () => {
    let q = changeType(written(), 'MULTIPLE_CHOICE');
    q = markCorrect(markCorrect(q, 'o1', true), 'o2', true);
    const single = changeType(q, 'SINGLE_CHOICE');
    expect(texts(single)).toEqual(['A', 'B', 'C']);
    expect(correct(single)).toEqual([false, true, false]);
  });

  it.each(['TRUE_FALSE', 'TEXT'] as const)('gives the options back after going through %s', (type) => {
    const before = markCorrect(written(), 'o1', true);
    const through = changeType(before, type);
    expect(texts(through)).toEqual(type === 'TEXT' ? [] : ['TRUE', 'FALSE']);
    const back = changeType(through, 'SINGLE_CHOICE');
    expect(back.options).toEqual(before.options);
  });

  it('remembers the true or false answer too, and goes through written to it', () => {
    let q = changeType(written(), 'TRUE_FALSE');
    q = markCorrect(q, q.options[1].key, true);
    q = changeType(changeType(changeType(q, 'TEXT'), 'MULTIPLE_CHOICE'), 'TRUE_FALSE');
    expect(correct(q)).toEqual([false, true]);
    expect(texts(changeType(q, 'SINGLE_CHOICE'))).toEqual(['A', 'B', 'C']);
  });

  it('gives a written answer two empty options when it becomes a choice with none to bring back', () => {
    const fresh = fromDetail({ ...detail, questions: [{ ...detail.questions[0], type: 'TEXT', options: [] }] });
    expect(texts(changeType(fresh.questions[0], 'SINGLE_CHOICE'))).toEqual(['', '']);
  });

  it('sends the whole list with the ids, and no ids for what is new', () => {
    const draft = fromDetail(detail);
    draft.questions.push(blankQuestion());
    const payload = toPayload({ ...draft, title: '  Fracciones  ' });

    expect(payload.title).toBe('Fracciones');
    expect(payload.questions?.[0]).toEqual({
      id: 'p1',
      type: 'SINGLE_CHOICE',
      question: '<p>¿Cuánto?</p>',
      points: 2,
      options: [
        { id: 'o1', option: 'Uno', isCorrect: true },
        { id: 'o2', option: 'Dos', isCorrect: false },
      ],
    });
    expect(payload.questions?.[1]).not.toHaveProperty('id');
    expect(payload.questions?.[1].options?.[0]).not.toHaveProperty('id');
  });

  it('takes the server’s ids by position, keeping what was typed meanwhile', () => {
    const sent = blankQuiz();
    const saved: QuizDetail = {
      ...detail,
      questions: [{ ...detail.questions[0], options: detail.questions[0].options }],
    };
    let now: QuizDraftState = updateQuestion(sent, sent.questions[0].key, (q) => ({
      ...q,
      question: '<p>más</p>',
      options: [{ ...q.options[0], option: 'escrito' }, q.options[1]],
    }));
    now = { ...now, questions: [...now.questions, blankQuestion()] };

    const merged = applyIds(now, savedIds(sent, saved));
    expect(merged.questions[0]).toMatchObject({ id: 'p1', question: '<p>más</p>' });
    expect(merged.questions[0].options.map((o) => [o.id, o.option])).toEqual([
      ['o1', 'escrito'],
      ['o2', ''],
    ]);
    expect(merged.questions[1].id).toBe('');
    expect(merged.questions[0].key).toBe(sent.questions[0].key);
  });

  it('forgets the ids of options the save left out', () => {
    const sent = updateQuestion(fromDetail(detail), fromDetail(detail).questions[0].key, (q) => q);
    const asText = updateQuestion(sent, sent.questions[0].key, (q) => changeType(q, 'TEXT'));
    const merged = applyIds(asText, savedIds(asText, { ...detail, questions: [{ ...detail.questions[0], options: [] }] }));

    expect(merged.questions[0].stash.choice.map((o) => o.id)).toEqual(['', '']);
  });

  it('knows when nothing is unsaved', () => {
    const draft = fromDetail(detail);
    const { key } = draft.questions[0];
    expect(snapshot(updateQuestion(draft, key, (q) => ({ ...q })))).toBe(snapshot(draft));
    expect(snapshot({ ...draft, details: '<p>Repaso</p><p></p>' })).not.toBe('');
    // An empty editor and no text are the same.
    expect(snapshot({ ...draft, details: '<p></p>' })).toBe(snapshot({ ...draft, details: '' }));
    // Going to another type and back changes nothing.
    const back = updateQuestion(draft, key, (q) => changeType(changeType(q, 'TEXT'), 'SINGLE_CHOICE'));
    expect(snapshot(back)).toBe(snapshot(draft));
    expect(snapshot({ ...draft, title: 'Otro' })).not.toBe(snapshot(draft));
    expect(snapshot(removeQuestion(draft, key))).not.toBe(snapshot(draft));
  });

  it('adds up only the points that are valid', () => {
    const quiz = blankQuiz();
    const with_ = (points: number | null) => ({ ...blankQuestion(), points });
    expect(totalPoints({ ...quiz, questions: [with_(2.5), with_(null), with_(101), with_(1)] })).toBe(3.5);
  });

  it('knows when a question holds something written', () => {
    const blank = blankQuestion();
    expect(hasContent(blank)).toBe(false);
    expect(hasContent({ ...blank, question: '<p></p>' })).toBe(false);
    expect(hasContent({ ...blank, question: '<p>x</p>' })).toBe(true);
    expect(hasContent(written())).toBe(true);
    expect(hasContent(changeType(written(), 'TEXT'))).toBe(true);
    expect(hasContent(changeType(blank, 'TRUE_FALSE'))).toBe(false);
  });

  it('reads a text with format as plain words', () => {
    expect(plainText('<p><strong>Su</strong>ma &amp; resta</p><ul><li><p>1 &lt; 2</p></li></ul>')).toBe(
      'Suma & resta 1 < 2',
    );
    expect(plainText('<p></p>')).toBe('');
  });
});

describe('moving and copying @FR-ACA-004.3', () => {
  const three = (): QuizDraftState => ({
    ...blankQuiz(),
    questions: ['a', 'b', 'c'].map((key) => ({ ...blankQuestion(), key })),
  });
  const keys = (quiz: QuizDraftState) => quiz.questions.map((q) => q.key);

  it('moves a question to any place, and nowhere past the ends', () => {
    const quiz = three();
    expect(keys(moveQuestion(quiz, 'c', 1))).toEqual(['a', 'c', 'b']);
    expect(keys(moveQuestion(quiz, 'c', 0))).toEqual(['c', 'a', 'b']);
    expect(keys(moveQuestion(quiz, 'a', 2))).toEqual(['b', 'c', 'a']);
    for (const same of [moveQuestion(quiz, 'a', -1), moveQuestion(quiz, 'c', 3), moveQuestion(quiz, 'x', 0)]) {
      expect(keys(same)).toEqual(['a', 'b', 'c']);
    }
    expect(snapshot(moveQuestion(quiz, 'a', 0))).toBe(snapshot(quiz));
  });

  it('moves an option with its mark', () => {
    const question = markCorrect(written(), 'o0', true);
    const moved = moveOption(question, 'o0', 1);
    expect(texts(moved)).toEqual(['B', 'A', 'C']);
    expect(correct(moved)).toEqual([false, true, false]);
    expect(moveOption(question, 'o2', 3).options).toBe(question.options);
  });

  it('puts an independent copy right after, without ids and with keys of its own', () => {
    const marked = Symbol('identity');
    const source = fromDetail(detail);
    const first = source.questions[0];
    Object.assign(first, { [marked]: 1 });
    Object.assign(first.options[0], { [marked]: 2 });
    const stashed = changeType(first, 'TRUE_FALSE');
    const quiz = duplicateQuestion({ ...source, questions: [stashed, blankQuestion()] }, stashed.key);
    const [original, made] = quiz.questions;

    expect(quiz.questions).toHaveLength(3);
    expect(made).toMatchObject({ type: 'TRUE_FALSE', question: original.question, points: 2, id: '' });
    const all = (q: QuestionDraft) => [q, ...q.options, ...q.stash.choice, ...q.stash.trueFalse];
    expect(all(made).map((each) => each.id)).toEqual(all(made).map(() => ''));
    const keysBefore = all(original).map((each) => each.key);
    expect(all(made).filter((each) => keysBefore.includes(each.key))).toEqual([]);
    expect(all(made).some((each) => marked in each)).toBe(false);
    expect(made.stash.choice.map((o) => [o.option, o.isCorrect])).toEqual([
      ['Uno', true],
      ['Dos', false],
    ]);
    expect(changeType(made, 'SINGLE_CHOICE').options.map((o) => o.option)).toEqual(['Uno', 'Dos']);
  });

  it('copies no more once there are 100 questions', () => {
    const full = { ...blankQuiz(), questions: Array.from({ length: QUIZ_LIMITS.questions }, blankQuestion) };
    expect(duplicateQuestion(full, full.questions[0].key)).toBe(full);
    const almost = removeQuestion(full, full.questions[99].key);
    expect(duplicateQuestion(almost, almost.questions[0].key).questions).toHaveLength(100);
  });
});

describe('what a student reads @FR-ACA-004.4', () => {
  it('has no answer key', () => {
    const quiz = fromDetail(detail);
    const paper = toPaper({ ...quiz, questions: [...quiz.questions, { ...blankQuestion(), type: 'TEXT', points: 0.3 }] });
    expect(paper.map((q) => [q.number, q.points, q.options.map((o) => o.text)])).toEqual([
      [1, 2, ['Uno', 'Dos']],
      [2, null, []],
    ]);
    expect(JSON.stringify(paper)).not.toContain('isCorrect');
  });

  it('cuts the title of a copy at 200, never in the middle of a character', () => {
    expect(cutTitle('a'.repeat(210))).toHaveLength(200);
    expect(cutTitle(`${'a'.repeat(199)}\u{1F600}`)).toBe('a'.repeat(199));
  });
});

describe('a corrected answer key @FR-ACA-004.16', () => {
  it('moves only the marks of its question', () => {
    const draft = blankQuiz();
    const question = draft.questions[0];
    const [a, b] = question.options;
    const saved = {
      ...draft,
      title: 'Escrito',
      questions: [{ ...question, id: 'p1', options: [{ ...a, id: 'a', isCorrect: true }, { ...b, id: 'b' }] }],
    };
    const changed = withKey(saved, 'p1', new Set(['b']));
    expect(changed.questions[0].options.map((o) => o.isCorrect)).toEqual([false, true]);
    expect([changed.title, changed.questions[0].options.map((o) => o.key)]).toEqual(['Escrito', [a.key, b.key]]);
    expect(withKey(saved, 'other', new Set(['b']))).toEqual(saved);
  });
});
