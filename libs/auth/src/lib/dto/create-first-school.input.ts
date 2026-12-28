import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { validationMessage } from '../errors/validation';

/** IAM-001 FR .15: the first school of an invited organization. */
export class CreateFirstSchoolInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty(validationMessage('validation.schoolNameRequired'))
  @MaxLength(120)
  name: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty(validationMessage('validation.shortNameRequired'))
  @MaxLength(10, validationMessage('validation.shortNameTooLong'))
  shortName: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsInt()
  @Min(2000)
  @Max(2100)
  currentYear?: number;
}
