import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, ValidateIf } from 'class-validator';
import { validationMessage } from '../errors/validation';
import { Language, LANGUAGES } from './language';

/**
 * LOC-001-S05: the optional `language` of the signed-out routes that create or activate an account.
 * Left out, or `es` / `en`; anything else is a 400.
 */
export function AccountLanguage(): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({ enum: LANGUAGES }),
    ValidateIf((_, value) => value !== undefined),
    IsIn([...LANGUAGES], validationMessage('validation.languageUnsupported')),
  ) as PropertyDecorator;
}

export class UpdateLanguageInput {
  /** `null` goes back to the organization's default. The field itself is required. */
  @ApiProperty({ enum: LANGUAGES, nullable: true })
  @ValidateIf((input: UpdateLanguageInput) => input.language !== null)
  @IsIn([...LANGUAGES], validationMessage('validation.languageInvalid'))
  language: Language | null;
}

export class UserLanguage {
  @ApiProperty({ enum: LANGUAGES, nullable: true, description: "The user's own choice" })
  language: Language | null;

  @ApiProperty({ enum: LANGUAGES, nullable: true, description: 'Default of the active organization' })
  organizationLanguage: Language | null;

  @ApiProperty({ enum: LANGUAGES, description: 'The language the interface is shown in' })
  effectiveLanguage: Language;
}
