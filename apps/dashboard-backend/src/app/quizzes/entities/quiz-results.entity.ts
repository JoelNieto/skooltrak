/** What the staff read of the results of a quiz (ACA-004 FR .15). Never sent to a student. */
import {
  QUIZ_PUBLISH_REASONS,
  QUIZ_QUESTION_TYPES,
  QUIZ_STUDENT_PROGRESS,
  QuizPublishReason,
  QuizQuestionKind,
  QuizStudentProgress,
} from '@/shared';
import { ApiProperty } from '@nestjs/swagger';
import { QUIZ_STATES, QuizScheduleState } from '../quiz-state';
import { QuizOptionView } from './quiz.entity';

const SCHEDULE_STATES = QUIZ_STATES.filter((state) => state !== 'DRAFT');

export class QuizResultsGroup {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, format: 'date-time' })
  opensAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  closesAt: Date;

  @ApiProperty({ enum: SCHEDULE_STATES })
  state: QuizScheduleState;

  @ApiProperty({ description: 'The group’s results are out' })
  published: boolean;
}

export class QuizResultsTotals {
  @ApiProperty({ type: 'integer' })
  students: number;

  @ApiProperty({ type: 'integer' })
  handedIn: number;

  @ApiProperty({ type: 'integer', description: 'Taking it now' })
  inProgress: number;

  @ApiProperty({ type: 'integer', description: 'Without an attempt, whether there is still time or not' })
  notStarted: number;

  @ApiProperty({ type: 'integer', description: 'Written answers that wait to be graded' })
  leftToGrade: number;
}

class QuizResultsPerson {
  @ApiProperty()
  firstName: string;

  @ApiProperty()
  fatherName: string;

  @ApiProperty({ type: String, nullable: true })
  motherName: string | null;
}

export class QuizResultsExtension {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: 'integer', description: 'The attempt it is for' })
  number: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Null to close with the group' })
  closesAt: Date | null;

  @ApiProperty({ type: 'integer' })
  extraMinutes: number;

  @ApiProperty()
  reason: string;

  @ApiProperty({ type: String, nullable: true, description: 'The name of who gave it last' })
  author: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  @ApiProperty({ description: 'Its attempt was started: it can’t be taken back' })
  used: boolean;
}

export class QuizResultsEarlierAttempt {
  @ApiProperty()
  attemptId: string;

  @ApiProperty({ type: 'integer' })
  number: number;

  @ApiProperty({ type: String, format: 'date-time' })
  submittedAt: Date;

  @ApiProperty({ type: Number, nullable: true })
  score: number | null;
}

export class QuizResultsStudent extends QuizResultsPerson {
  @ApiProperty()
  studentId: string;

  @ApiProperty({
    description: 'Still in the course; if not, and not answering, they can’t be given more time or another chance',
  })
  enrolled: boolean;

  @ApiProperty({ enum: QUIZ_STUDENT_PROGRESS })
  status: QuizStudentProgress;

  @ApiProperty({ type: 'integer', description: 'Of the latest attempt, the one that counts; 0 with none' })
  attemptNumber: number;

  @ApiProperty({ type: 'integer', description: 'The attempt that more time given now would be for' })
  nextNumber: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'When the quiz closes for this student: the later of the group’s closing and their own',
  })
  closesAt: Date;

  @ApiProperty({
    type: () => QuizResultsExtension,
    nullable: true,
    description: 'The one for `nextNumber`, or else for the latest attempt',
  })
  extension: QuizResultsExtension | null;

  @ApiProperty({
    type: () => [QuizResultsEarlierAttempt],
    description: 'The attempts a later one replaced, latest first',
  })
  earlier: QuizResultsEarlierAttempt[];

  @ApiProperty({ type: String, nullable: true })
  attemptId: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startedAt: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submittedAt: Date | null;

  @ApiProperty({ description: 'Handed in because the time ran out' })
  autoSubmitted: boolean;

  @ApiProperty({ type: 'integer' })
  answeredCount: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Null until handed in and fully graded' })
  score: number | null;

  @ApiProperty({ type: 'integer' })
  leftToGrade: number;
}

export class QuizResultsQuestion {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: 'integer', description: 'Its place in the quiz, from 1' })
  number: number;

  @ApiProperty({ enum: QUIZ_QUESTION_TYPES })
  type: QuizQuestionKind;

  @ApiProperty({ description: 'Text with format' })
  text: string;

  @ApiProperty()
  points: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'From 0 to 1, over the attempts handed in: the share of right answers, or the average of the points of a written question. Null with nothing to count, and while any answer to the question waits to be graded',
  })
  correctShare: number | null;

  @ApiProperty({ type: 'integer', description: 'Attempts handed in that answered it' })
  answered: number;
}

export class QuizResultsPublishing {
  @ApiProperty()
  published: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  publishedAt: Date | null;

  @ApiProperty({ type: String, nullable: true, description: 'The name of who published' })
  publishedBy: string | null;

  @ApiProperty()
  canPublish: boolean;

  @ApiProperty({ enum: QUIZ_PUBLISH_REASONS, isArray: true, description: 'Why it can’t be published' })
  reasons: QuizPublishReason[];

  @ApiProperty({
    type: 'integer',
    description: 'Still taking it within the group’s time: `IN_PROGRESS`. Who has more time isn’t among them',
  })
  answering: number;
}

export class QuizResults {
  @ApiProperty({ type: () => [QuizResultsGroup], description: 'The scheduled groups, by name' })
  groups: QuizResultsGroup[];

  @ApiProperty({ type: String, nullable: true, description: 'The group of these results; null with none scheduled' })
  classGroupId: string | null;

  @ApiProperty({ description: 'The quiz has a written question, so its results are published by hand' })
  hasWritten: boolean;

  @ApiProperty({ type: 'integer', nullable: true, description: 'The quiz’s, without anyone’s extra minutes' })
  timeLimitMinutes: number | null;

  @ApiProperty({ description: 'The school’s IANA timezone' })
  timezone: string;

  @ApiProperty({
    description:
      'Students of a published group can be reading the right answers, or could before a later chance (BR .14)',
  })
  rightAnswersOut: boolean;

  @ApiProperty()
  totalPoints: number;

  @ApiProperty({ type: () => QuizResultsTotals })
  totals: QuizResultsTotals;

  @ApiProperty({ type: Number, nullable: true, description: 'In points, of the attempts handed in with a score' })
  average: number | null;

  @ApiProperty({ type: () => [QuizResultsStudent], description: 'By first name, then surnames, as the gradebook lists them' })
  students: QuizResultsStudent[];

  @ApiProperty({ type: () => [QuizResultsQuestion] })
  questions: QuizResultsQuestion[];

  @ApiProperty({ type: () => QuizResultsPublishing })
  publish: QuizResultsPublishing;
}

export class QuizAttemptStudent extends QuizResultsPerson {
  @ApiProperty()
  id: string;
}

export class QuizAttemptGroup {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

export class QuizScoreChange {
  @ApiProperty({ type: Number, nullable: true, description: 'Null for the first grading of a written answer' })
  previous: number | null;

  @ApiProperty()
  points: number;

  @ApiProperty({ type: String, nullable: true })
  reason: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'The name of who made the change' })
  author: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class QuizAttemptQuestion {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: 'integer' })
  number: number;

  @ApiProperty({ enum: QUIZ_QUESTION_TYPES })
  type: QuizQuestionKind;

  @ApiProperty({ description: 'Text with format' })
  text: string;

  @ApiProperty()
  points: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Null while a written answer waits to be graded' })
  earned: number | null;

  @ApiProperty()
  answered: boolean;

  @ApiProperty({ type: [String], description: 'The options the student chose' })
  optionIds: string[];

  @ApiProperty({ type: String, nullable: true, description: 'The student’s written answer' })
  answerText: string | null;

  @ApiProperty({ type: () => [QuizOptionView] })
  options: QuizOptionView[];

  @ApiProperty({ type: String, nullable: true, description: 'What `PATCH /quiz-answers/:id` takes; null when the question wasn’t answered' })
  answerId: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'To send back when grading it' })
  version: string | null;

  @ApiProperty({ type: String, nullable: true })
  comment: string | null;

  @ApiProperty({ description: 'A person set the points, which a change of the answer key keeps' })
  gradedByHand: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When a person set the points' })
  gradedAt: Date | null;

  @ApiProperty({ type: String, nullable: true, description: 'The name of who set the points' })
  gradedBy: string | null;

  @ApiProperty({ type: () => [QuizScoreChange], description: 'The changes of its points, newest first' })
  history: QuizScoreChange[];
}

export class QuizAttemptDetail {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: 'integer' })
  number: number;

  @ApiProperty({ description: 'A later attempt replaced it: it can be read, not graded' })
  superseded: boolean;

  @ApiProperty({ type: () => QuizAttemptStudent })
  student: QuizAttemptStudent;

  @ApiProperty({ type: () => QuizAttemptGroup, description: 'The group whose schedule it was started in' })
  classGroup: QuizAttemptGroup;

  @ApiProperty({ type: String, format: 'date-time' })
  startedAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  submittedAt: Date;

  @ApiProperty()
  autoSubmitted: boolean;

  @ApiProperty({ type: Number, nullable: true })
  score: number | null;

  @ApiProperty()
  totalPoints: number;

  @ApiProperty({ type: 'integer' })
  leftToGrade: number;

  @ApiProperty({ description: 'The student can see the score: changing points needs a reason' })
  reasonRequired: boolean;

  @ApiProperty({ type: () => [QuizAttemptQuestion] })
  questions: QuizAttemptQuestion[];
}
