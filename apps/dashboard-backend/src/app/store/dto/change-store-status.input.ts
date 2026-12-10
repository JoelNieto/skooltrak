import { $Enums } from '@generated/prisma';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class ChangeStoreStatusInput {
  @IsEnum($Enums.StoreStatus)
  status: $Enums.StoreStatus;

  /** Required when pausing: what families read while the store is closed (1-280 characters). */
  @ApiPropertyOptional({ maxLength: 280 })
  @IsOptional()
  @IsString()
  @MaxLength(280, { message: 'El mensaje admite hasta 280 caracteres.' })
  pauseMessage?: string;

  /** Optional when pausing: the school day the store comes back (`YYYY-MM-DD`, after today). */
  @ApiPropertyOptional({ example: '2027-01-08' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de regreso no es válida.' })
  reopensAt?: string;
}
