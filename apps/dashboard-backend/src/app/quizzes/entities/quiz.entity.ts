import { QUIZ_QUESTION_TYPES, QuizQuestionKind } from '@/shared';
import { ApiProperty } from '@nestjs/swagger';

/** Worked out from the schedules (BR .1); every quiz is a draft until they exist. */
export const QUIZ_STATES = ['DRAFT'] as const;
export type QuizState = (typeof QUIZ_STATES)[number];

export class QuizCourseRef {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

export class QuizListItem {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ type: () => QuizCourseRef })
  course: QuizCourseRef;

  @ApiProperty()
  questionCount: number;

  @ApiProperty()
  totalPoints: number;

  @ApiProperty({ enum: QUIZ_STATES })
  state: QuizState;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class QuizListMeta {
  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty()
  hasNextPage: boolean;

  @ApiProperty()
  hasPreviousPage: boolean;
}

export class QuizListPage {
  @ApiProperty({ type: () => [QuizListItem] })
  data: QuizListItem[];

  @ApiProperty({ type: () => QuizListMeta })
  meta: QuizListMeta;
}

export class QuizOptionView {
  @ApiProperty()
  id: string;

  @ApiProperty({ description: 'Plain text; `TRUE` or `FALSE` in a true or false question' })
  option: string;

  @ApiProperty()
  isCorrect: boolean;
}

export class QuizQuestionView {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: QUIZ_QUESTION_TYPES })
  type: QuizQuestionKind;

  @ApiProperty({ description: 'Text with format' })
  question: string;

  @ApiProperty({ type: Number, nullable: true })
  points: number | null;

  @ApiProperty({ type: () => [QuizOptionView] })
  options: QuizOptionView[];
}

export class QuizDetail {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ description: 'Instructions, as text with format' })
  details: string;

  @ApiProperty({ type: () => QuizCourseRef })
  course: QuizCourseRef;

  @ApiProperty({ enum: QUIZ_STATES })
  state: QuizState;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  @ApiProperty({ type: () => [QuizQuestionView] })
  questions: QuizQuestionView[];
}

export class QuizRemoved {
  @ApiProperty()
  id: string;
}
