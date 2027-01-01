import { validationMessage } from '@/auth/errors';
import { QUIZ_MAX_SENT_CELLS } from '@/shared';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

/** Whether the quiz counts for the grade (ACA-004 FR .18); counting needs both of the others. */
export class QuizGradebookSettingsInput {
  @ApiProperty()
  @IsBoolean()
  counts: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'A category of the course; with `counts`' })
  @IsOptional()
  @IsString()
  bucketId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'A period of the school; with `counts`' })
  @IsOptional()
  @IsString()
  periodId?: string | null;
}

/** One cell to write: the grade to be sent and the version of the cell, both as the teacher saw them. */
export class SendQuizCellInput {
  @ApiProperty()
  @IsString()
  studentId: string;

  @ApiProperty()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  grade: number;

  @ApiProperty({ type: String, nullable: true, description: 'The `version` of the cell as read' })
  @IsOptional()
  @IsString()
  version: string | null;
}

const Cells = () => validationMessage('validation.quizSendCells', { max: QUIZ_MAX_SENT_CELLS });

export class SendQuizGradesInput {
  @ApiProperty({ type: () => [SendQuizCellInput], minItems: 1, maxItems: QUIZ_MAX_SENT_CELLS })
  @IsArray(Cells())
  @ArrayMinSize(1, Cells())
  @ArrayMaxSize(QUIZ_MAX_SENT_CELLS, Cells())
  @IsObject({ each: true, ...Cells() })
  @ValidateNested({ each: true })
  @Type(() => SendQuizCellInput)
  cells: SendQuizCellInput[];

  @ApiPropertyOptional({ description: 'Why published grades change (ASM-001 BR .8), 3 to 300 characters' })
  @IsOptional()
  @IsString()
  reason?: string;
}
