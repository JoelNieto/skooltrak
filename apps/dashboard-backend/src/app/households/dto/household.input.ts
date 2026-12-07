import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** A new household: `POST /households`, or inline in `POST /students` (PPL-002 FR .9, BR .4). */
export class HouseholdInput {
  /** *"Familia Castillo Pérez"*; required. */
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  name: string;

  /** The family address; required for a new household. */
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  address: string;

  /** Home phone; optional. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  phone?: string;
}

/** `PUT /households/:id`: only what is sent changes. Saving an address clears *Revisar dirección*. */
export class UpdateHouseholdInput {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  phone?: string;
}
