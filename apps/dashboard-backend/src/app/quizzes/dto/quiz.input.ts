import { validationMessage } from '@/auth/errors';
import { isQuizPoints, QUIZ_LIMITS, QUIZ_QUESTION_TYPES, QuizQuestionKind } from '@/shared';
import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  ValidateIf,
  ValidateNested,
  ArrayMinSize,
  ArrayUnique,
} from 'class-validator';

/** Plain text as it is stored: without outer spaces, nor the character the database can't hold. */
export const plainText = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.split('\u0000').join('').trim() : value;

/** Left out, not sent as null. */
const Sent = () => ValidateIf((_, value) => value !== undefined);

const TimeLimit = () => {
  const message = validationMessage('validation.quizTimeLimit', { max: QUIZ_LIMITS.maxTimeLimit });
  return (target: object, property: string) => {
    ApiPropertyOptional({
      type: 'integer',
      nullable: true,
      minimum: QUIZ_LIMITS.minTimeLimit,
      maximum: QUIZ_LIMITS.maxTimeLimit,
      description: 'Minutes to answer; null for no limit',
    })(target, property);
    IsOptional()(target, property);
    IsInt(message)(target, property);
    Min(QUIZ_LIMITS.minTimeLimit, message)(target, property);
    Max(QUIZ_LIMITS.maxTimeLimit, message)(target, property);
  };
};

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

  @TimeLimit()
  timeLimitMinutes?: number | null;

  @ApiPropertyOptional({ description: 'Students see one question at a time instead of all on one page' })
  @Sent()
  @IsBoolean()
  oneAtATime?: boolean;

  @ApiPropertyOptional({ description: 'Whether students are shown the right answers once they may see them' })
  @Sent()
  @IsBoolean()
  showAnswers?: boolean;

  @ApiPropertyOptional({ description: 'Whether the teachers of the school may read and copy it (BR .21)' })
  @Sent()
  @IsBoolean()
  shared?: boolean;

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

const Groups = () => validationMessage('validation.quizGroups', { max: QUIZ_LIMITS.scheduleGroups });

const ExtraMinutes = () => validationMessage('validation.quizExtraMinutes', { max: QUIZ_LIMITS.maxExtraMinutes });
const ExtensionReason = () =>
  validationMessage('validation.quizExtensionReason', {
    min: QUIZ_LIMITS.minReasonLength,
    max: QUIZ_LIMITS.maxReasonLength,
  });

/** More time or another chance for one student (FR .22). */
export class QuizExtensionInput {
  @ApiProperty({ description: 'The group under which the results list the student' })
  @IsString()
  classGroupId: string;

  @ApiProperty()
  @IsString()
  studentId: string;

  @ApiProperty({
    type: 'integer',
    minimum: 1,
    description: 'The attempt it is for, as the teacher saw it: `nextNumber` of the results',
  })
  @IsInt(validationMessage('validation.quizAttemptNumber'))
  @Min(1, validationMessage('validation.quizAttemptNumber'))
  number: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '2027-01-13T09:00',
    description: 'The student’s own closing, school-local `YYYY-MM-DDTHH:mm`; null to close with the group',
  })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  closesAt: string | null;

  @ApiProperty({ type: 'integer', minimum: 0, maximum: QUIZ_LIMITS.maxExtraMinutes })
  @IsInt(ExtraMinutes())
  @Min(0, ExtraMinutes())
  @Max(QUIZ_LIMITS.maxExtraMinutes, ExtraMinutes())
  extraMinutes: number;

  @ApiProperty({
    minLength: QUIZ_LIMITS.minReasonLength,
    maxLength: QUIZ_LIMITS.maxReasonLength,
    description: 'For the staff; the student never reads it',
  })
  @Transform(plainText)
  @IsString(ExtensionReason())
  @Length(QUIZ_LIMITS.minReasonLength, QUIZ_LIMITS.maxReasonLength, ExtensionReason())
  reason: string;
}

/** One opening and closing time for several groups, on the school's clock. */
export class ScheduleQuizInput {
  @ApiProperty({ type: [String], minItems: 1, maxItems: QUIZ_LIMITS.scheduleGroups, uniqueItems: true })
  @IsArray(Groups())
  @ArrayMinSize(1, Groups())
  @ArrayMaxSize(QUIZ_LIMITS.scheduleGroups, Groups())
  @ArrayUnique(Groups())
  @IsString({ each: true, ...Groups() })
  classGroupIds: string[];

  @ApiProperty({ example: '2027-01-12T08:00', description: 'School-local, `YYYY-MM-DDTHH:mm`' })
  @IsString()
  opensAt: string;

  @ApiProperty({ example: '2027-01-12T09:00', description: 'School-local, `YYYY-MM-DDTHH:mm`' })
  @IsString()
  closesAt: string;
}
