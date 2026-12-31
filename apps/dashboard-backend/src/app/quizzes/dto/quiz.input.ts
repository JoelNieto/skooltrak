import { validationMessage } from '@/auth/errors';
import { isQuizPoints, QUIZ_LIMITS, QUIZ_QUESTION_TYPES, QuizQuestionKind } from '@/shared';
import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  ValidateBy,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

/** Plain text as it is stored: without outer spaces, nor the character the database can't hold. */
const plainText = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.split('\u0000').join('').trim() : value;

/** Left out, not sent as null. */
const Sent = () => ValidateIf((_, value) => value !== undefined);

const TitleLength = () =>
  Length(1, QUIZ_LIMITS.titleLength, validationMessage('validation.quizTitle', { max: QUIZ_LIMITS.titleLength }));

export class QuizOptionInput {
  @ApiPropertyOptional({ description: 'The id of an option of this question; left out for a new one' })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty({ description: 'Plain text', maxLength: QUIZ_LIMITS.optionLength })
  @Transform(plainText)
  @IsString()
  @MaxLength(
    QUIZ_LIMITS.optionLength,
    validationMessage('validation.quizOptionLength', { max: QUIZ_LIMITS.optionLength }),
  )
  option: string;

  @ApiProperty()
  @IsBoolean()
  isCorrect: boolean;
}

export class QuizQuestionInput {
  @ApiPropertyOptional({ description: 'The id of a question of this quiz; left out for a new one' })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty({ enum: QUIZ_QUESTION_TYPES })
  @IsIn([...QUIZ_QUESTION_TYPES], validationMessage('validation.quizQuestionType'))
  type: QuizQuestionKind;

  @ApiProperty({ description: 'Text with format; may be empty in a draft' })
  @IsString()
  question: string;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: QUIZ_LIMITS.minPoints,
    maximum: QUIZ_LIMITS.maxPoints,
    multipleOf: QUIZ_LIMITS.pointsStep,
  })
  @IsOptional()
  @ValidateBy({ name: 'quizPoints', validator: { validate: isQuizPoints } }, validationMessage('validation.quizPoints'))
  points?: number | null;

  @ApiPropertyOptional({
    type: () => [QuizOptionInput],
    description: 'In order. Ignored for a written answer; for true or false, the true one and then the false one',
  })
  @Sent()
  @IsArray()
  @ArrayMaxSize(QUIZ_LIMITS.options, validationMessage('validation.quizTooManyOptions', { max: QUIZ_LIMITS.options }))
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => QuizOptionInput)
  options?: QuizOptionInput[];
}

class QuizContentInput {
  @ApiPropertyOptional({ description: 'Instructions, as text with format' })
  @Sent()
  @IsString()
  details?: string;

  @ApiPropertyOptional({ type: () => [QuizQuestionInput], description: 'The whole list, in order' })
  @Sent()
  @IsArray()
  @ArrayMaxSize(
    QUIZ_LIMITS.questions,
    validationMessage('validation.quizTooManyQuestions', { max: QUIZ_LIMITS.questions }),
  )
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => QuizQuestionInput)
  questions?: QuizQuestionInput[];
}

export class CreateQuizInput extends QuizContentInput {
  @ApiProperty({ minLength: 1, maxLength: QUIZ_LIMITS.titleLength })
  @Transform(plainText)
  @TitleLength()
  title: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty(validationMessage('validation.quizCourse'))
  courseId: string;
}

/** What is left out stays as it is. */
export class UpdateQuizInput extends QuizContentInput {
  @ApiPropertyOptional({ minLength: 1, maxLength: QUIZ_LIMITS.titleLength })
  @Transform(plainText)
  @Sent()
  @TitleLength()
  title?: string;

  @ApiPropertyOptional()
  @Sent()
  @IsString()
  @IsNotEmpty(validationMessage('validation.quizCourse'))
  courseId?: string;
}

/** Where a copy goes and what it is called; the rest comes from the quiz copied. */
export class CopyQuizInput extends PickType(CreateQuizInput, ['title', 'courseId']) {}
