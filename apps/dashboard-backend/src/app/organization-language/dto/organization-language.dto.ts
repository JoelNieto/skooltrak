import { Language, LANGUAGES } from '@/auth';
import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class UpdateOrganizationLanguageInput {
  @ApiProperty({ enum: LANGUAGES })
  @IsIn([...LANGUAGES], { message: 'defaultLanguage must be es or en' })
  defaultLanguage: Language;
}

export class OrganizationLanguage {
  @ApiProperty({ enum: LANGUAGES, description: 'Default of the active organization' })
  defaultLanguage: Language;

  @ApiProperty({ description: 'People of the organization with no language of their own' })
  followers: number;
}
