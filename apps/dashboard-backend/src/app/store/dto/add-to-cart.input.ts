import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class AddToCartInput {
  @IsString()
  @IsNotEmpty()
  variantId: string;

  @IsInt()
  @Min(1)
  quantity: number;

  /** STO-001-S08 BR .12: the child it is for. A guardian always sends one; teachers and staff leave it out. */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  studentId?: string | null;
}
