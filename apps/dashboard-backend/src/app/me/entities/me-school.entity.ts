import { $Enums } from '@generated/prisma';
import { ApiProperty } from '@nestjs/swagger';

/** A school of the caller's organization, with only what the sidebar needs (no address, contacts or settings). */
export class MeSchool {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() shortName: string;
  @ApiProperty({ type: String, nullable: true }) slug: string | null;
  /** Storage key of the logo. */
  @ApiProperty({ type: String, nullable: true }) logo: string | null;
  /** Signed URL of the logo, or null. */
  @ApiProperty({ type: String, nullable: true }) logoUrl: string | null;
  @ApiProperty({ type: String, nullable: true }) city: string | null;
  @ApiProperty({ type: String, nullable: true }) primaryColor: string | null;
  /** STO-001: whether to show *Tienda*; OFF when the school has no store settings. */
  @ApiProperty({ enum: ['OFF', 'DRAFT', 'OPEN', 'PAUSED'] }) storeStatus: $Enums.StoreStatus;
}
