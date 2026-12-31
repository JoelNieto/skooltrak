import {
  isQuizAnswerPoints,
  isQuizPoints,
  QUIZ_LIMITS,
  QUIZ_QUESTION_TYPES,
  QuizQuestionDraft,
  quizIssues,
  quizQuestionIssues,
} from './quizzes';

const complete: QuizQuestionDraft = {
  type: 'SINGLE_CHOICE',
  question: '<p>¿Cuánto es 1 + 1?</p>',
  points: 1,
  options: [
    { option: '2', isCorrect: true },
    { option: '3', isCorrect: false },
  ],
};
const issues = (change: Partial<QuizQuestionDraft>) => quizQuestionIssues({ ...complete, ...change });
const options = (...list: [string, boolean][]) => list.map(([option, isCorrect]) => ({ option, isCorrect }));

describe('what a quiz still needs (ACA-004 BR .2)', () => {
  it('has four types and its limits', () => {
    expect(QUIZ_QUESTION_TYPES).toEqual(['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'TEXT']);
    expect(QUIZ_LIMITS).toMatchObject({ questions: 100, options: 10, titleLength: 200, optionLength: 500 });
  });

  it.each([0.5, 1, 1.5, 99.5, 100])('accepts %s points (BR .3)', (points) => expect(isQuizPoints(points)).toBe(true));
  it.each([0, -1, 0.25, 0.7, 100.5, NaN, Infinity, '1', null, undefined])('refuses %s points (BR .3)', (points) =>
    expect(isQuizPoints(points)).toBe(false),
  );

  it('finds nothing in a complete question', () => expect(quizQuestionIssues(complete)).toEqual([]));

  it.each([
    ['no text', { question: '<p></p>' }, ['NO_TEXT']],
    ['only spaces', { question: '<p>&nbsp; </p>' }, ['NO_TEXT']],
    ['no points', { points: null }, ['NO_POINTS']],
    ['no options', { options: [] }, ['TOO_FEW_OPTIONS', 'NO_CORRECT_OPTION']],
    ['one option', { options: options(['2', true]) }, ['TOO_FEW_OPTIONS']],
    ['an empty option', { options: options(['2', true], ['  ', false]) }, ['EMPTY_OPTION']],
    ['no correct one', { options: options(['2', false], ['3', false]) }, ['NO_CORRECT_OPTION']],
    ['two correct', { options: options(['2', true], ['3', true]) }, ['MANY_CORRECT_OPTIONS']],
    ['repeated', { options: options(['Árbol', true], [' árbol ', false]) }, ['REPEATED_OPTIONS']],
  ] as [string, Partial<QuizQuestionDraft>, string[]][])('reports %s', (_name, change, expected) => {
    expect(issues(change)).toEqual(expected);
  });

  it('allows several correct options only in multiple choice', () => {
    const both = options(['2', true], ['3', true]);
    expect(issues({ type: 'MULTIPLE_CHOICE', options: both })).toEqual([]);
    expect(issues({ type: 'TRUE_FALSE', options: options(['TRUE', true], ['FALSE', true]) })).toEqual([
      'MANY_CORRECT_OPTIONS',
    ]);
  });

  it('asks a written answer only for its text and points', () => {
    expect(issues({ type: 'TEXT', options: [] })).toEqual([]);
    expect(issues({ type: 'TEXT', question: '', points: undefined, options: undefined })).toEqual(['NO_TEXT', 'NO_POINTS']);
  });

  it('reports a quiz with its questions', () => {
    expect(quizIssues({ title: ' ', questions: [] })).toEqual([{ code: 'NO_TITLE' }, { code: 'NO_QUESTIONS' }]);
    expect(quizIssues({ title: 'Q', questions: [complete, { ...complete, points: null }] })).toEqual([
      { code: 'NO_POINTS', question: 1 },
    ]);
    expect(quizIssues({ title: 'Q', questions: [complete] })).toEqual([]);
  });
});

describe('the points a teacher gives an answer (ACA-004 BR .12)', () => {
  it('go from 0 to what the question is worth, with one decimal at most', () => {
    for (const points of [0, 0.1, 0.7, 1, 2.4, 2.5]) expect(isQuizAnswerPoints(points, 2.5)).toBe(true);
    for (const points of [-0.1, 2.6, 1.25, Number.NaN, Infinity, '1', null]) {
      expect(isQuizAnswerPoints(points, 2.5)).toBe(false);
    }
  });
});
