/** What the staff read before sending the scores of a quiz to the gradebook (ACA-004 FR .18, .19). */
import {
  QUIZ_CELL_CHANGES,
  QUIZ_GRADEBOOK_REASONS,
  QuizCellChange,
  QuizGradebookReason,
} from '@/shared';
import { ApiProperty } from '@nestjs/swagger';

export class QuizGradebookRef {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

export class QuizGradebookPeriod extends QuizGradebookRef {
  @ApiProperty({ description: 'The caller may change its grades today' })
  writable: boolean;
}

export class QuizGradebookColumn {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  published: boolean;

  @ApiProperty({ type: () => QuizGradebookRef })
  bucket: QuizGradebookRef;

  @ApiProperty({ type: () => QuizGradebookRef })
  period: QuizGradebookRef;
}

export class QuizGradebookScale {
  @ApiProperty()
  minimum: number;

  @ApiProperty()
  maximum: number;
}

export class QuizGradebookGroup extends QuizGradebookRef {
  @ApiProperty({ description: 'The group’s results are out' })
  published: boolean;
}

export class QuizGradebookCurrent {
  @ApiProperty({ type: Number, nullable: true })
  score: number | null;

  @ApiProperty()
  excused: boolean;
}

export class QuizGradebookCell {
  @ApiProperty()
  studentId: string;

  @ApiProperty()
  firstName: string;

  @ApiProperty()
  fatherName: string;

  @ApiProperty({ type: String, nullable: true })
  motherName: string | null;

  @ApiProperty({ description: 'The group the student took the quiz with' })
  classGroupId: string;

  @ApiProperty()
  points: number;

  @ApiProperty({ description: 'The grade to be sent' })
  grade: number;

  @ApiProperty({ type: () => QuizGradebookCurrent, nullable: true, description: 'What the cell has now' })
  current: QuizGradebookCurrent | null;

  @ApiProperty({ type: String, nullable: true, description: 'To be sent back as read' })
  version: string | null;

  @ApiProperty({ enum: QUIZ_CELL_CHANGES })
  change: QuizCellChange;
}

export class QuizGradebook {
  @ApiProperty()
  counts: boolean;

  @ApiProperty({ type: String, nullable: true })
  bucketId: string | null;

  @ApiProperty({ type: String, nullable: true })
  periodId: string | null;

  @ApiProperty({ type: () => [QuizGradebookRef], description: 'The course’s categories' })
  buckets: QuizGradebookRef[];

  @ApiProperty({ type: () => [QuizGradebookPeriod], description: 'The periods of the school’s current year' })
  periods: QuizGradebookPeriod[];

  @ApiProperty({ type: String, nullable: true, description: 'The period that contains the latest closing date' })
  proposedPeriodId: string | null;

  @ApiProperty({ type: () => QuizGradebookColumn, nullable: true, description: 'The column the quiz filled' })
  column: QuizGradebookColumn | null;

  @ApiProperty({ type: () => QuizGradebookScale, nullable: true })
  scale: QuizGradebookScale | null;

  @ApiProperty()
  totalPoints: number;

  @ApiProperty({ type: () => [QuizGradebookGroup], description: 'The scheduled groups' })
  groups: QuizGradebookGroup[];

  @ApiProperty({ description: 'Nothing stands in the way of sending' })
  canSend: boolean;

  @ApiProperty({ enum: QUIZ_GRADEBOOK_REASONS, isArray: true })
  reasons: QuizGradebookReason[];

  @ApiProperty({ description: 'The column is published, so changing its cells asks for a reason' })
  reasonRequired: boolean;

  @ApiProperty({ type: () => [QuizGradebookCell], description: 'By name; only of published groups' })
  cells: QuizGradebookCell[];

  @ApiProperty({ type: 'integer', description: 'Students of published groups with no handed-in attempt' })
  notTaken: number;

  @ApiProperty({ type: 'integer', description: 'With a score, but no longer in the course' })
  notEnrolled: number;
}
