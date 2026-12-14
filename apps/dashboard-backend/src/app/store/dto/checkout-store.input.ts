import { $Enums } from '@generated/prisma';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

/** STO-001-S08 BR .13: how one child's order (or "Para mí", `studentId` null) is delivered. */
export class CheckoutDeliveryInput {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  studentId?: string | null;

  @ApiProperty({ enum: ['PICKUP', 'CLASSROOM'] })
  @IsIn(['PICKUP', 'CLASSROOM'])
  method: 'PICKUP' | 'CLASSROOM';
}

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

  /** STO-001-S08 BR .16: the delivery of each order, one entry per child in the cart (plus "Para mí"). Optional: a tickets-only cart has none (S10), and omitting it means []. */
  @ApiPropertyOptional({ type: [CheckoutDeliveryInput] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CheckoutDeliveryInput)
  deliveries?: CheckoutDeliveryInput[];
}
