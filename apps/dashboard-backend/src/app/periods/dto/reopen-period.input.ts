import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { REASON_MAX, REASON_MIN, REOPEN_REASON_INVALID } from '../period-closure';

/** Why a closed period is being reopened; trimmed, 3–300 characters (BR-ASM-002.8). */
export class ReopenPeriodInput {
  @ApiProperty({ minLength: REASON_MIN, maxLength: REASON_MAX, example: 'Corrección de nota de Ana' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: REOPEN_REASON_INVALID })
  @Length(REASON_MIN, REASON_MAX, { message: REOPEN_REASON_INVALID })
  reason: string;
}
