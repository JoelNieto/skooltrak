/**
 * What a student's page receives (BR-ACA-004.11). Apart from the staff's types on purpose: only
 * `review` carries the answer key; it, and the points and comments of `written`, are sent when BR .14 allows it.
 */
import {
  QUIZ_ANSWERS_VISIBILITY,
  QUIZ_QUESTION_TYPES,
  QUIZ_RESULT_STATUSES,
  QuizAnswersVisibility,
  QuizQuestionKind,
  QuizResultStatus,
} from '@/shared';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const STUDENT_QUIZ_STATUSES = ['UPCOMING', 'OPEN', 'IN_PROGRESS', 'HANDED_IN', 'MISSED'] as const;
export type StudentQuizStatus = (typeof STUDENT_QUIZ_STATUSES)[number];

export class StudentQuizCourse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

export class StudentQuizAttempt {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  startedAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  deadlineAt: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submittedAt: Date | null;

  @ApiProperty({ description: 'Handed in because the time ran out' })
  autoSubmitted: boolean;

  @ApiProperty({ type: 'integer' })
  answeredCount: number;
}

export class StudentQuizResult {
  @ApiProperty({ enum: QUIZ_RESULT_STATUSES, description: '`WAITING`: the teacher hasn’t published the results' })
  status: QuizResultStatus;

  @ApiPropertyOptional({ description: 'The total, in points; only when `SCORED`' })
  score?: number;

  @ApiProperty({
    enum: QUIZ_ANSWERS_VISIBILITY,
    description:
      'The right answers: `SHOWN` in `review`; `LATER`, once the results are out and the quiz has closed for every group and for every student with their own closing; `NEVER`, the teacher turned them off',
  })
  answers: QuizAnswersVisibility;
}

export class StudentQuizItem {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ type: () => StudentQuizCourse })
  course: StudentQuizCourse;

  @ApiProperty({ type: String, format: 'date-time' })
  opensAt: Date;

  @ApiProperty({ type: String, format: 'date-time', description: 'The student’s own' })
  closesAt: Date;

  @ApiProperty({ type: 'integer' })
  questionCount: number;

  @ApiProperty()
  totalPoints: number;

  @ApiProperty({ type: 'integer', nullable: true, description: 'The student’s own' })
  timeLimitMinutes: number | null;

  @ApiProperty({ enum: STUDENT_QUIZ_STATUSES })
  status: StudentQuizStatus;

  @ApiProperty({ description: 'The student’s closing or time limit isn’t that of the group' })
  extended: boolean;

  @ApiProperty({ description: 'Open or in progress for another attempt, which counts in place of the one before' })
  newChance: boolean;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Only when open again after an attempt: its score in points, which counts until the new one starts; null while it can’t be seen',
  })
  previousScore?: number | null;

  @ApiPropertyOptional({ type: () => StudentQuizAttempt, description: 'Once started' })
  attempt?: StudentQuizAttempt;

  @ApiPropertyOptional({ type: () => StudentQuizResult, description: 'Once handed in' })
  result?: StudentQuizResult;
}

export class StudentQuizList {
  @ApiProperty({ type: String, format: 'date-time', description: 'The server’s time' })
  now: Date;

  @ApiProperty({ description: 'The school’s IANA timezone' })
  timezone: string;

  @ApiProperty({
    type: () => [StudentQuizItem],
    description: 'Open and in progress by closing, then upcoming by opening, then the last 100 past ones',
  })
  data: StudentQuizItem[];
}

export class StudentQuizOption {
  @ApiProperty()
  id: string;

  @ApiProperty({ description: 'Plain text; `TRUE` or `FALSE` in a true or false question' })
  text: string;
}

export class StudentQuizQuestion {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: QUIZ_QUESTION_TYPES })
  type: QuizQuestionKind;

  @ApiProperty({ description: 'Text with format' })
  text: string;

  @ApiProperty({ description: 'What the question is worth' })
  points: number;

  @ApiProperty({ type: () => [StudentQuizOption] })
  options: StudentQuizOption[];
}

export class StudentQuizAnswer {
  @ApiProperty()
  questionId: string;

  @ApiProperty({ type: [String] })
  optionIds: string[];

  @ApiProperty({ type: String, nullable: true })
  text: string | null;
}

export class StudentQuizReviewOption extends StudentQuizOption {
  @ApiProperty()
  isCorrect: boolean;
}

export class StudentQuizReviewQuestion {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: QUIZ_QUESTION_TYPES })
  type: QuizQuestionKind;

  @ApiProperty({ description: 'Text with format' })
  text: string;

  @ApiProperty({ description: 'What the question is worth' })
  points: number;

  @ApiProperty({ description: 'The points the student got' })
  earned: number;

  @ApiProperty({ type: [String], description: 'The options the student chose' })
  optionIds: string[];

  @ApiProperty({ type: String, nullable: true, description: 'The student’s written answer' })
  answerText: string | null;

  @ApiProperty({ type: () => [StudentQuizReviewOption] })
  options: StudentQuizReviewOption[];

  @ApiProperty({ type: String, nullable: true, description: 'The teacher’s comment' })
  comment: string | null;
}

export class StudentQuizWrittenAnswer {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: 'integer', description: 'The question’s place in the quiz, from 1' })
  number: number;

  @ApiProperty({ description: 'The question, as text with format' })
  text: string;

  @ApiProperty({ description: 'What the question is worth' })
  points: number;

  @ApiProperty({ type: String, nullable: true, description: 'The student’s written answer' })
  answerText: string | null;

  @ApiProperty({ description: 'The points the student got' })
  earned: number;

  @ApiProperty({ type: String, nullable: true, description: 'The teacher’s comment' })
  comment: string | null;
}

export class StudentQuizDetail extends StudentQuizItem {
  @ApiProperty({ type: String, format: 'date-time', description: 'The server’s time' })
  now: Date;

  @ApiProperty({ description: 'The school’s IANA timezone' })
  timezone: string;

  @ApiPropertyOptional({ description: 'Instructions, as text with format; once the quiz has opened' })
  details?: string;

  @ApiPropertyOptional({ description: 'Only with an attempt in progress' })
  oneAtATime?: boolean;

  @ApiPropertyOptional({ type: () => [StudentQuizQuestion], description: 'Only with an attempt in progress' })
  questions?: StudentQuizQuestion[];

  @ApiPropertyOptional({ type: () => [StudentQuizAnswer], description: 'Only with an attempt in progress' })
  answers?: StudentQuizAnswer[];

  @ApiPropertyOptional({
    type: () => [StudentQuizReviewQuestion],
    description: 'The graded quiz, only when `result.answers` is `SHOWN`',
  })
  review?: StudentQuizReviewQuestion[];

  @ApiPropertyOptional({
    type: () => [StudentQuizWrittenAnswer],
    description:
      'Their written answers, graded; only when `result.answers` is `NEVER`, the results are out and the quiz has closed for every group',
  })
  written?: StudentQuizWrittenAnswer[];
}

export class StudentQuizAnswerSaved {
  @ApiProperty({ type: String, format: 'date-time', description: 'The server’s time' })
  now: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  savedAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  deadlineAt: Date;

  @ApiProperty({ type: 'integer' })
  answeredCount: number;
}
