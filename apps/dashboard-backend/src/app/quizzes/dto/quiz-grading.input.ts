import { validationMessage } from '@/auth/errors';
import { QUIZ_LIMITS } from '@/shared';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNumber, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { plainText } from './quiz.input';

/** Left out, not sent as null. */
const Sent = () => ValidateIf((_, value) => value !== undefined);

const Reason = () => (target: object, property: string) => {
  ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: QUIZ_LIMITS.minReasonLength,
    maxLength: QUIZ_LIMITS.maxReasonLength,
    description: 'Needed once a student can see the score',
  })(target, property);
  Transform(plainText)(target, property);
  IsOptional()(target, property);
  IsString()(target, property);
};

export class GradeQuizAnswerInput {
  @ApiProperty({ minimum: 0, description: 'Up to what the question is worth, with one decimal at most' })
  @IsNumber({}, validationMessage('validation.quizPointsNumber'))
  points: number;

  @ApiPropertyOptional({
    maxLength: QUIZ_LIMITS.commentLength,
    description: 'Plain text; left out, it stays, and empty clears it',
  })
  @Transform(plainText)
  @Sent()
  @IsString()
  @MaxLength(
    QUIZ_LIMITS.commentLength,
    validationMessage('validation.quizCommentLength', { max: QUIZ_LIMITS.commentLength }),
  )
  comment?: string;

  @Reason()
  reason?: string | null;

  @ApiProperty({ description: 'The `version` of the answer as it was read' })
  @IsString()
  version: string;
}

const Options = () => validationMessage('validation.quizAnswerOptions', { max: QUIZ_LIMITS.options });

export class QuizKeyInput {
  @ApiProperty({ type: [String], maxItems: QUIZ_LIMITS.options, description: 'The options that are correct' })
  @IsArray(Options())
  @ArrayMaxSize(QUIZ_LIMITS.options, Options())
  @IsString({ each: true, ...Options() })
  correctOptionIds: string[];

  @Reason()
  reason?: string | null;
}
