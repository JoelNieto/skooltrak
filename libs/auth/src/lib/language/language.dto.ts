import { ApiProperty } from '@nestjs/swagger';
import { IsIn, ValidateIf } from 'class-validator';
import { validationMessage } from '../errors/validation';
import { Language, LANGUAGES } from './language';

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
