/**
 * The state rules of the quiz editor (ACA-004), apart from the component: adding, removing, moving, copying
 * and changing questions, what is sent, how the saved answer's ids are taken and whether anything is unsaved.
 */
import type { CreateQuizInput, QuizDetail, QuizQuestionInput } from '@/api-client-dashboard';
import { cleanRichText, isQuizPoints, QUIZ_LIMITS, QuizQuestionKind, TRUE_FALSE_OPTIONS } from '@/shared';
import type { PaperQuestion } from './quiz-paper';

/** `key` names a row on this page for as long as it lives; `id` is the server's ('' until saved). */
export interface OptionDraft {
  key: string;
  id: string;
  option: string;
  isCorrect: boolean;
}

export interface QuestionDraft {
  key: string;
  id: string;
  type: QuizQuestionKind;
  question: string;
  points: number | null;
  options: OptionDraft[];
  /** Options of the other kinds, so that changing the type back brings them again. */
  stash: { choice: OptionDraft[]; trueFalse: OptionDraft[] };
}

export interface QuizDraftState {
  title: string;
  courseId: string;
  details: string;
  /** Minutes to answer; null for no limit. */
  timeLimitMinutes: number | null;
  /** FR-ACA-004.23: the students see one question at a time. */
  oneAtATime: boolean;
  /** The students see the right answers once they may (BR .14). */
  showAnswers: boolean;
  /** FR-ACA-004.24: the teachers of the school may read and copy it. */
  shared: boolean;
  questions: QuestionDraft[];
}

let lastKey = 0;
const newKey = () => `k${++lastKey}`;

export const blankOption = (option = ''): OptionDraft => ({ key: newKey(), id: '', option, isCorrect: false });

export const blankQuestion = (): QuestionDraft => ({
  key: newKey(),
  id: '',
  type: 'SINGLE_CHOICE',
  question: '',
  points: 1,
  options: [blankOption(), blankOption()],
  stash: { choice: [], trueFalse: [] },
});

export const blankQuiz = (): QuizDraftState => ({
  title: '',
  courseId: '',
  details: '',
  timeLimitMinutes: null,
  oneAtATime: false,
  showAnswers: true,
  shared: false,
  questions: [blankQuestion()],
});

export function fromDetail(quiz: QuizDetail): QuizDraftState {
  return {
    title: quiz.title,
    courseId: quiz.course.id,
    details: quiz.details,
    timeLimitMinutes: quiz.timeLimitMinutes,
    oneAtATime: quiz.oneAtATime,
    showAnswers: quiz.showAnswers,
    shared: !!quiz.shared,
    questions: quiz.questions.map((q) => ({
      key: newKey(),
      id: q.id,
      type: q.type,
      question: q.question,
      points: q.points,
      options: q.options.map((o) => ({ key: newKey(), id: o.id, option: o.option, isCorrect: o.isCorrect })),
      stash: { choice: [], trueFalse: [] },
    })),
  };
}

export function updateQuestion(
  quiz: QuizDraftState,
  key: string,
  change: (question: QuestionDraft) => QuestionDraft,
): QuizDraftState {
  return { ...quiz, questions: quiz.questions.map((q) => (q.key === key ? change(q) : q)) };
}

export const removeQuestion = (quiz: QuizDraftState, key: string): QuizDraftState => ({
  ...quiz,
  questions: quiz.questions.filter((q) => q.key !== key),
});

/** The list with the item at `from` moved to `to`; the same list when there is nowhere to go. */
function moved<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function moveQuestion(quiz: QuizDraftState, key: string, to: number): QuizDraftState {
  const from = quiz.questions.findIndex((q) => q.key === key);
  return { ...quiz, questions: moved(quiz.questions, from, to) };
}

export function moveOption(question: QuestionDraft, key: string, to: number): QuestionDraft {
  const from = question.options.findIndex((o) => o.key === key);
  return { ...question, options: moved(question.options, from, to) };
}

/**
 * A new question with the same content, not saved yet. Written field by field: a spread would also copy
 * what signal forms keeps on the object to tell the items of a list apart.
 */
function copyQuestion({ type, question, points, options, stash }: QuestionDraft): QuestionDraft {
  const option = ({ option: text, isCorrect }: OptionDraft): OptionDraft => ({ ...blankOption(text), isCorrect });
  return {
    key: newKey(),
    id: '',
    type,
    question,
    points,
    options: options.map(option),
    stash: { choice: stash.choice.map(option), trueFalse: stash.trueFalse.map(option) },
  };
}

/** The copy goes right after the question. Nothing changes at the limit of questions. */
export function duplicateQuestion(quiz: QuizDraftState, key: string): QuizDraftState {
  const at = quiz.questions.findIndex((q) => q.key === key);
  if (at < 0 || quiz.questions.length >= QUIZ_LIMITS.questions) return quiz;
  const questions = [...quiz.questions];
  questions.splice(at + 1, 0, copyQuestion(questions[at]));
  return { ...quiz, questions };
}

/** The questions as a student reads them: no answer key. */
export function toPaper(quiz: QuizDraftState): PaperQuestion[] {
  return quiz.questions.map((q, i) => ({
    key: q.key,
    number: i + 1,
    type: q.type,
    text: cleanRichText(q.question),
    points: isQuizPoints(q.points) ? q.points : null,
    options: q.type === 'TEXT' ? [] : q.options.map((o) => ({ key: o.key, text: o.option.trim() })),
  }));
}

/** "Copy of …" may pass the limit of a title, and a cut must not leave half a character. */
export const cutTitle = (title: string): string =>
  title.slice(0, QUIZ_LIMITS.titleLength).replace(/[\uD800-\uDBFF]$/, '').trim();

const isChoice = (type: QuizQuestionKind) => type === 'SINGLE_CHOICE' || type === 'MULTIPLE_CHOICE';

/** Single choice keeps only the first correct option. */
function onlyFirstCorrect(options: OptionDraft[]): OptionDraft[] {
  const first = options.findIndex((o) => o.isCorrect);
  return options.map((o, i) => (o.isCorrect && i !== first ? { ...o, isCorrect: false } : o));
}

/** Changes the type keeping what can be kept. */
export function changeType(question: QuestionDraft, type: QuizQuestionKind): QuestionDraft {
  if (type === question.type) return question;
  const stash = { ...question.stash };
  if (isChoice(question.type) && !isChoice(type)) stash.choice = question.options;
  if (question.type === 'TRUE_FALSE') stash.trueFalse = question.options;

  let options: OptionDraft[] = [];
  if (isChoice(type)) {
    options = isChoice(question.type) ? question.options : stash.choice;
    if (!isChoice(question.type) && !options.length) options = [blankOption(), blankOption()];
    if (type === 'SINGLE_CHOICE') options = onlyFirstCorrect(options);
  } else if (type === 'TRUE_FALSE') {
    options = stash.trueFalse.length ? stash.trueFalse : TRUE_FALSE_OPTIONS.map((option) => blankOption(option));
  }
  return { ...question, type, options, stash };
}

export function addOption(question: QuestionDraft): QuestionDraft {
  if (question.options.length >= QUIZ_LIMITS.options) return question;
  return { ...question, options: [...question.options, blankOption()] };
}

export const removeOption = (question: QuestionDraft, key: string): QuestionDraft => ({
  ...question,
  options: question.options.filter((o) => o.key !== key),
});

/** A radio moves the mark; a checkbox of multiple choice sets or takes its own. */
export function markCorrect(question: QuestionDraft, key: string, checked: boolean): QuestionDraft {
  const many = question.type === 'MULTIPLE_CHOICE';
  return {
    ...question,
    options: question.options.map((o) => ({
      ...o,
      isCorrect: o.key === key ? checked : many ? o.isCorrect : false,
    })),
  };
}

/** The draft with the answer key of a saved question as the server now has it (FR .16). */
export function withKey(quiz: QuizDraftState, questionId: string, correct: ReadonlySet<string>): QuizDraftState {
  const mark = (option: OptionDraft) => ({ ...option, isCorrect: correct.has(option.id) });
  return {
    ...quiz,
    questions: quiz.questions.map((q) => (q.id === questionId ? { ...q, options: q.options.map(mark) } : q)),
  };
}

/** Whether deleting it would lose something the teacher wrote. */
export function hasContent(question: QuestionDraft): boolean {
  const written = [...question.options, ...question.stash.choice].some(
    (o) => !TRUE_FALSE_OPTIONS.some((fixed) => fixed === o.option) && o.option.trim() !== '',
  );
  return written || cleanRichText(question.question) !== '';
}

const toQuestionInput = (q: QuestionDraft): QuizQuestionInput => ({
  ...(q.id && { id: q.id }),
  type: q.type,
  question: q.question,
  points: q.points,
  options:
    q.type === 'TEXT'
      ? []
      : q.options.map((o) => ({ ...(o.id && { id: o.id }), option: o.option, isCorrect: o.isCorrect })),
});

export const toPayload = (quiz: QuizDraftState): CreateQuizInput => ({
  title: quiz.title.trim(),
  courseId: quiz.courseId,
  details: quiz.details,
  timeLimitMinutes: quiz.timeLimitMinutes,
  oneAtATime: quiz.oneAtATime,
  showAnswers: quiz.showAnswers,
  shared: quiz.shared,
  questions: quiz.questions.map(toQuestionInput),
});

/** The server's ids of what was sent, by key. It answers in the order sent. */
export function savedIds(sent: QuizDraftState, saved: QuizDetail): Map<string, string> {
  const ids = new Map<string, string>();
  sent.questions.forEach((question, i) => {
    const stored = saved.questions[i];
    if (!stored) return;
    ids.set(question.key, stored.id);
    if (question.type === 'TEXT') return;
    question.options.forEach((option, j) => {
      const id = stored.options[j]?.id;
      if (id) ids.set(option.key, id);
    });
  });
  return ids;
}

/**
 * The draft, as it is now, with the server's ids. What wasn't sent has none: whatever it had before
 * was deleted by this save.
 */
export function applyIds(quiz: QuizDraftState, ids: ReadonlyMap<string, string>): QuizDraftState {
  const option = (o: OptionDraft) => ({ ...o, id: ids.get(o.key) ?? '' });
  return {
    ...quiz,
    questions: quiz.questions.map((q) => ({
      ...q,
      id: ids.get(q.key) ?? '',
      options: q.options.map(option),
      stash: { choice: q.stash.choice.map(option), trueFalse: q.stash.trueFalse.map(option) },
    })),
  };
}

/** What a save would write, as one string: two drafts with the same one have nothing unsaved between them. */
export function snapshot(quiz: QuizDraftState): string {
  const payload = toPayload(quiz);
  return JSON.stringify({
    ...payload,
    details: cleanRichText(payload.details),
    questions: payload.questions?.map((q) => ({
      ...q,
      question: cleanRichText(q.question),
      options: q.options?.map((o) => ({ ...o, option: o.option.trim() })),
    })),
  });
}

export const totalPoints = (quiz: QuizDraftState): number =>
  quiz.questions.reduce((sum, q) => sum + (isQuizPoints(q.points) ? q.points : 0), 0);

const UNESCAPE: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ' };

/** The words of a text with format, on one line. */
export function plainText(html: string): string {
  return cleanRichText(html)
    .replace(/<\/(p|h\d|li|pre|blockquote|td|th|tr)>|<(br|hr)>/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|nbsp);/g, (entity) => UNESCAPE[entity])
    .replace(/\s+/g, ' ')
    .trim();
}
