import { ApiProperty } from '@nestjs/swagger';
import { Equals, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { validationMessage } from '../errors/validation';
import type { Language } from '../language/language';
import { AccountLanguage } from '../language/language.dto';

/** IAM-001 FR .11–.12: create the invitee's account and accept the invitation. */
export class AcceptOrgInvitationInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty(validationMessage('validation.firstNameRequired'))
  @MaxLength(80)
  firstName: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty(validationMessage('validation.lastNameRequired'))
  @MaxLength(80)
  lastName: string;

  @ApiProperty()
  @IsString()
  @MinLength(8, validationMessage('validation.passwordTooShort'))
  password: string;

  @ApiProperty()
  @Equals(true, validationMessage('validation.termsRequired'))
  acceptTerms: boolean;

  @AccountLanguage()
  language?: Language;
}
