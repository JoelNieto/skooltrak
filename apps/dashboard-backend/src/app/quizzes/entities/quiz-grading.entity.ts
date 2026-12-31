/** What the staff read when grading (ACA-004 FR .14, .16). Never sent to a student. */
import { ApiProperty } from '@nestjs/swagger';

export class QuizToGradeGroup {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

export class QuizToGradeQuestion {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: 'integer', description: 'Its place in the quiz, from 1' })
  number: number;

  @ApiProperty({ description: 'Text with format' })
  text: string;

  @ApiProperty({ description: 'What the question is worth' })
  points: number;

  @ApiProperty({ type: 'integer', description: 'Handed-in answers of the group that aren’t blank' })
  answers: number;

  @ApiProperty({ type: 'integer', description: 'Of those, how many wait to be graded' })
  leftToGrade: number;
}

export class QuizToGradeStudent {
  @ApiProperty()
  id: string;

  @ApiProperty()
  firstName: string;

  @ApiProperty()
  fatherName: string;

  @ApiProperty({ type: String, nullable: true })
  motherName: string | null;
}

export class QuizToGradeAnswer {
  @ApiProperty()
  id: string;

  @ApiProperty()
  attemptId: string;

  @ApiProperty({ type: () => QuizToGradeStudent })
  student: QuizToGradeStudent;

  @ApiProperty({ description: 'The student’s written answer' })
  text: string;

  @ApiProperty({ type: Number, nullable: true, description: 'Null while it waits to be graded' })
  points: number | null;

  @ApiProperty({ type: String, nullable: true })
  comment: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When a person set the points' })
  gradedAt: Date | null;

  @ApiProperty({ type: String, nullable: true, description: 'The name of who set the points' })
  gradedBy: string | null;

  @ApiProperty({ description: 'To send back when grading it' })
  version: string;
}

export class QuizToGrade {
  @ApiProperty({ type: () => [QuizToGradeGroup], description: 'The scheduled groups, by name' })
  groups: QuizToGradeGroup[];

  @ApiProperty({ type: String, nullable: true, description: 'The group of these answers; null with none scheduled' })
  classGroupId: string | null;

  @ApiProperty({ description: 'The group’s students can see their scores: changing points needs a reason' })
  reasonRequired: boolean;

  @ApiProperty({ type: 'integer', description: 'Written answers of the group that wait to be graded' })
  leftToGrade: number;

  @ApiProperty({ type: () => [QuizToGradeQuestion], description: 'The written questions, in order' })
  questions: QuizToGradeQuestion[];

  @ApiProperty({ type: String, nullable: true, description: 'The question of `answers`' })
  questionId: string | null;

  @ApiProperty({ type: () => [QuizToGradeAnswer], description: 'In the order of the students in the results' })
  answers: QuizToGradeAnswer[];
}

export class QuizLeftToGrade {
  @ApiProperty({ type: 'integer', description: 'Answers to this question, in the group' })
  question: number;

  @ApiProperty({ type: 'integer', description: 'Written answers of the group' })
  group: number;
}

export class QuizGradedAnswer {
  @ApiProperty()
  id: string;

  @ApiProperty()
  attemptId: string;

  @ApiProperty({ type: Number, nullable: true })
  points: number | null;

  @ApiProperty({ type: String, nullable: true })
  comment: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When a person set the points' })
  gradedAt: Date | null;

  @ApiProperty({ type: String, nullable: true, description: 'The name of who set the points' })
  gradedBy: string | null;

  @ApiProperty({ description: 'Its new version' })
  version: string;

  @ApiProperty({ type: Number, nullable: true, description: 'The attempt’s; null while an answer waits' })
  score: number | null;

  @ApiProperty({ type: () => QuizLeftToGrade })
  leftToGrade: QuizLeftToGrade;
}

export class QuizKeyEffect {
  @ApiProperty({ type: 'integer', description: 'Handed-in answers whose points change' })
  changed: number;

  @ApiProperty({ type: 'integer' })
  up: number;

  @ApiProperty({ type: 'integer' })
  down: number;

  @ApiProperty({ type: 'integer', description: 'Handed-in answers to the question that keep points set by hand' })
  keptByHand: number;

  @ApiProperty({ description: 'A student can see their score: the change needs a reason' })
  reasonRequired: boolean;
}
