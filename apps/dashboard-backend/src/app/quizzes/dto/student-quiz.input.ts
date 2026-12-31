import { validationMessage } from '@/auth/errors';
import { QUIZ_LIMITS } from '@/shared';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsString, MaxLength, ValidateIf } from 'class-validator';

/** Left out, not sent as null. */
const Sent = () => ValidateIf((_, value) => value !== undefined);

const Options = () => validationMessage('validation.quizAnswerOptions', { max: QUIZ_LIMITS.options });

/** The whole answer to a question: what was there is replaced, and an empty one clears it. */
export class SaveQuizAnswerInput {
  @ApiPropertyOptional({ type: [String], maxItems: QUIZ_LIMITS.options, description: 'For a closed question' })
  @Sent()
  @IsArray(Options())
  @ArrayMaxSize(QUIZ_LIMITS.options, Options())
  @IsString({ each: true, ...Options() })
  optionIds?: string[];

  @ApiPropertyOptional({ maxLength: QUIZ_LIMITS.answerLength, description: 'Plain text, for a written answer' })
  // The database can't hold that character.
  @Transform(({ value }) => (typeof value === 'string' ? value.split('\u0000').join('') : value))
  @Sent()
  @IsString()
  @MaxLength(
    QUIZ_LIMITS.answerLength,
    validationMessage('validation.quizAnswerLength', { max: QUIZ_LIMITS.answerLength }),
  )
  text?: string;
}
