import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { UpdateStoreProductVariantInput } from './update-store-product-variant.input';

export class UpdateStoreProductInput {
    @IsString()
  @IsNotEmpty()
  id: string;

    @IsOptional()
  @IsString()
  categoryId?: string | null;

    @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Escribe el nombre del producto.' })
  @MaxLength(300)
  name?: string;

    @IsOptional()
  @IsString()
  @MaxLength(8000)
  description?: string;

    @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

    @IsOptional()
  @IsBoolean()
  active?: boolean;

  /** STO-001-S10: `DIGITAL` makes the product an event ticket (needs `eventAt`, only the size Única). Default `PICKUP`. */
  @IsOptional()
  @IsIn(['PICKUP', 'DIGITAL'])
  fulfillment?: 'PICKUP' | 'DIGITAL';

  /** STO-001-S10: the event's date and time (ISO 8601), required for a digital product. */
  @IsOptional()
  @IsDateString()
  eventAt?: string | null;

    @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateStoreProductVariantInput)
  variants?: UpdateStoreProductVariantInput[];
}
