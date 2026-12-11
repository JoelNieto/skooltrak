import { $Enums } from '@generated/prisma';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateStoreOrderStatusInput {
  @IsString()
  @IsNotEmpty()
  orderId: string;

  @IsEnum($Enums.StoreOrderStatus)
  status: $Enums.StoreOrderStatus;

  /** Why the order is cancelled (3 to 300 characters); required when `status` is CANCELLED. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
