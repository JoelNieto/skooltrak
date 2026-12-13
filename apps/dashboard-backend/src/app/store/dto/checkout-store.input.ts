import { $Enums } from '@generated/prisma';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CheckoutStoreInput {
  @IsString()
  @IsNotEmpty()
  schoolId: string;

  /** The note for the store; trimmed, at most 300 characters (checked in the service), empty means none. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  /** How the buyer pays (BR-STO-001.14). Refused with 409 when it isn't one of the methods offered to them. */
  @ApiPropertyOptional({ enum: $Enums.StorePaymentMethod, enumName: 'StorePaymentMethod' })
  @IsOptional()
  @IsEnum($Enums.StorePaymentMethod)
  paymentMethod?: $Enums.StorePaymentMethod;
}
