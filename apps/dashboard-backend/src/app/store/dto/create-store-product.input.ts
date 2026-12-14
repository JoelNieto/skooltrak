import { Type } from 'class-transformer';
import {
  ArrayMinSize,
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
import { CreateStoreProductVariantInput } from './create-store-product-variant.input';

export class CreateStoreProductInput {
    @IsString()
  @IsNotEmpty()
  schoolId: string;

    @IsOptional()
  @IsString()
  @IsNotEmpty()
  categoryId?: string;

    @IsString()
  @IsNotEmpty({ message: 'Escribe el nombre del producto.' })
  @MaxLength(300)
  name: string;

    @IsOptional()
  @IsString()
  @MaxLength(8000)
  description?: string;

    @IsNumber()
  @Min(0)
  price: number;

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

    @IsArray()
  @ArrayMinSize(1, { message: 'Agrega al menos una talla.' })
  @ValidateNested({ each: true })
  @Type(() => CreateStoreProductVariantInput)
  variants: CreateStoreProductVariantInput[];
}
