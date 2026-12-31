import { apiError } from '@/auth/errors';
import { cleanRichText, QuizQuestionKind, TRUE_FALSE_OPTIONS } from '@/shared';
import { BadRequestException } from '@nestjs/common';
import { QuizOptionInput, QuizQuestionInput } from './dto/quiz.input';

export interface OptionData {
  option: string;
  isCorrect: boolean;
  position: number;
}

export interface QuestionData {
  type: QuizQuestionKind;
  question: string;
  points: number | null;
  position: number;
}

export interface NewQuestion extends QuestionData {
  options: OptionData[];
}

/** A question as it is in the database. */
export interface StoredQuestion {
  id: string;
  type: string;
  question: string;
  points: unknown;
  position: number;
  options: { id: string; option: string; isCorrect: boolean; position: number }[];
}

/** What has to be written for the stored list to become the one sent. */
export interface QuestionChanges {
  create: NewQuestion[];
  update: { id: string; data: QuestionData }[];
  delete: string[];
  createOptions: (OptionData & { questionId: string })[];
  updateOptions: { id: string; data: OptionData }[];
  deleteOptions: string[];
}

/** A written answer has no options; true or false has those two, in that order. */
function optionsOf({ type, options = [] }: QuizQuestionInput): (Omit<QuizOptionInput, 'option'> & { option: string })[] {
  if (type === 'TEXT') return [];
  if (type !== 'TRUE_FALSE') return options;
  if (options.length > TRUE_FALSE_OPTIONS.length) {
    throw new BadRequestException(apiError('work.quizTrueFalseOptions'));
  }
  return TRUE_FALSE_OPTIONS.map((option, i) => ({
    id: options[i]?.id,
    isCorrect: options[i]?.isCorrect ?? false,
    option,
  }));
}

const differs = <T extends object>(data: T, stored: object) =>
  Object.entries(data).some(([key, value]) => (stored as Record<string, unknown>)[key] !== value);

/**
 * Matches the questions sent with the stored ones by id: those with an id are updated, those without
 * are new and the stored ones that are missing go. The same for the options of each question.
 * Positions follow the order sent. An id that isn't of this quiz (or an option's, of its question), or
 * that comes twice, is refused. Only what differs is listed.
 */
export function questionChanges(stored: StoredQuestion[], sent: QuizQuestionInput[]): QuestionChanges {
  const changes: QuestionChanges = {
    create: [],
    update: [],
    delete: [],
    createOptions: [],
    updateOptions: [],
    deleteOptions: [],
  };
  const unknown = () => new BadRequestException(apiError('work.quizItemUnknown'));
  const left = new Map(stored.map((q) => [q.id, q]));

  sent.forEach((input, position) => {
    const data: QuestionData = {
      type: input.type,
      question: cleanRichText(input.question),
      points: input.points ?? null,
      position,
    };
    const options = optionsOf(input);

    if (!input.id) {
      if (options.some((o) => o.id)) throw unknown();
      changes.create.push({
        ...data,
        options: options.map(({ option, isCorrect }, i) => ({ option, isCorrect, position: i })),
      });
      return;
    }

    const current = left.get(input.id);
    if (!current) throw unknown();
    left.delete(input.id);
    const before = {
      ...current,
      question: cleanRichText(current.question),
      points: current.points === null ? null : Number(current.points),
    };
    if (differs(data, before)) changes.update.push({ id: current.id, data });

    const leftOptions = new Map(current.options.map((o) => [o.id, o]));
    options.forEach(({ id, option, isCorrect }, i) => {
      const optionData = { option, isCorrect, position: i };
      if (!id) {
        changes.createOptions.push({ ...optionData, questionId: current.id });
        return;
      }
      const found = leftOptions.get(id);
      if (!found) throw unknown();
      leftOptions.delete(id);
      if (differs(optionData, found)) changes.updateOptions.push({ id, data: optionData });
    });
    changes.deleteOptions.push(...leftOptions.keys());
  });

  changes.delete.push(...left.keys());
  return changes;
}

export const hasChanges = (changes: QuestionChanges) => Object.values(changes).some((list) => list.length > 0);
