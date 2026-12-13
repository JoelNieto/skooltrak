import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

/** FR-STO-001.5 / .7: the editable settings of a store. Only the fields sent change; blank text clears it. */
export class UpdateStoreSettingsInput {
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  pickupLocation?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  pickupHours?: string;

  /** The store link (`School.slug`), checked against BR-STO-001.4. */
  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  slug?: string;

  /** STO-001-S03: notify the managers of each new order. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyManagers?: boolean;

  /** STO-001-S07: show the school's logo and colour on the store (off: a neutral store icon). */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  useSchoolBranding?: boolean;

  /** STO-001-S16 BR .14: card payments on or off; off leaves pay at pickup (and the family account, S09). */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  cardEnabled?: boolean;

  /** STO-001-S09 BR .14: guardians with a family account can charge the order to it. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  chargeToAccountEnabled?: boolean;

  /** STO-001-S08: pickup at the store on or off (BR .5 needs pickup or classroom). */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  pickupEnabled?: boolean;

  /** STO-001-S08 BR .13: deliver to the child's classroom on or off (off by default). */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  classroomDeliveryEnabled?: boolean;
}
