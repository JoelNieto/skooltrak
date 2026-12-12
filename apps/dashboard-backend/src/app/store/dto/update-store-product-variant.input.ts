import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/**
 * STO-001-S14: an existing size (with `id`) changes its stock by `stockDelta`; a new size (no `id`) starts at
 * `stock`. Sending an absolute `stock` for an existing size answers 400.
 */
export class UpdateStoreProductVariantInput {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  label: string;

  /** New sizes only: the starting stock (default 0). */
  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  /** Existing sizes only: units to add (positive) or take off (negative). */
  @IsOptional()
  @IsInt()
  stockDelta?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
