import { QUIZ_QUESTION_TYPES, QuizQuestionKind } from '@/shared';
import { ApiProperty } from '@nestjs/swagger';
import { QUIZ_STATES, QuizScheduleState, QuizState } from '../quiz-state';

const SCHEDULE_STATES = QUIZ_STATES.filter((state) => state !== 'DRAFT');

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

  @ApiProperty({ description: 'The teachers of the school may read and copy it' })
  shared: boolean;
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

export class QuizGroupSchedule {
  @ApiProperty({ type: String, format: 'date-time' })
  opensAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  closesAt: Date;

  @ApiProperty({ enum: SCHEDULE_STATES })
  state: QuizScheduleState;

  @ApiProperty({ description: 'A student of the group has started the quiz' })
  started: boolean;

  @ApiProperty({
    description:
      'The group’s results are out: published by a teacher for a quiz with written questions, or else the group has closed',
  })
  published: boolean;
}

export class QuizGroup {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ description: 'False for a scheduled group that is no longer in the course’s study plan' })
  inCourse: boolean;

  @ApiProperty({ type: () => QuizGroupSchedule, nullable: true })
  schedule: QuizGroupSchedule | null;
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

  @ApiProperty({ type: 'integer', nullable: true })
  timeLimitMinutes: number | null;

  @ApiProperty({ description: 'Students see one question at a time instead of all on one page' })
  oneAtATime: boolean;

  @ApiProperty({ description: 'Whether students are shown the right answers once they may see them' })
  showAnswers: boolean;

  @ApiProperty({ description: 'The teachers of the school may read and copy it' })
  shared: boolean;

  @ApiProperty({ description: 'The school’s IANA timezone, in which the schedules are read and written' })
  timezone: string;

  @ApiProperty({ description: 'A student has started the quiz: the questions, time limit and `oneAtATime` are locked' })
  started: boolean;

  @ApiProperty({ type: () => [QuizGroup], description: 'The course’s class groups, by name' })
  groups: QuizGroup[];
}

export class SharedQuizListItem {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ type: () => QuizCourseRef })
  course: QuizCourseRef;

  @ApiProperty({ type: String, nullable: true, description: 'Who teaches the course now' })
  teacher: string | null;

  @ApiProperty()
  questionCount: number;

  @ApiProperty()
  totalPoints: number;

  @ApiProperty({ type: String, format: 'date-time' })
  sharedAt: Date;
}

export class SharedQuizListPage {
  @ApiProperty({ type: () => [SharedQuizListItem] })
  data: SharedQuizListItem[];

  @ApiProperty({ type: () => QuizListMeta })
  meta: QuizListMeta;
}

/** A shared quiz to read: only what BR .21 allows. */
export class SharedQuizDetail {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ description: 'Instructions, as text with format' })
  details: string;

  @ApiProperty({ type: () => QuizCourseRef })
  course: QuizCourseRef;

  @ApiProperty({ type: String, nullable: true, description: 'Who teaches the course now' })
  teacher: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  timeLimitMinutes: number | null;

  @ApiProperty({ description: 'Students see one question at a time instead of all on one page' })
  oneAtATime: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  sharedAt: Date;

  @ApiProperty({ type: () => [QuizQuestionView] })
  questions: QuizQuestionView[];
}

export class QuizRemoved {
  @ApiProperty()
  id: string;
}
