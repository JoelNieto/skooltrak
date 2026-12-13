import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class ProcessStorePaymentInput {
  /** STO-001-S08: the orders one payment covers (one per child); all are paid or none. */
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  orderIds: string[];

  /** Simulate failed payment when false (default: success). */
  @IsOptional()
  @IsBoolean()
  simulateSuccess?: boolean;
}
