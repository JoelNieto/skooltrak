import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class UpdateCartItemInput {
  @IsString()
  @IsNotEmpty()
  cartItemId: string;

  /** The new quantity; leave it out when only moving the line to another child. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;

  /** STO-001-S08: moves the line to this child (null: "Para mí"), merging it into a line of the same size. */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  studentId?: string | null;
}
