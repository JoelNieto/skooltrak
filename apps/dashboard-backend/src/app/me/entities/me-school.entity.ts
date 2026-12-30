import { $Enums } from '@generated/prisma';
import { ApiProperty } from '@nestjs/swagger';

/** A school of the caller's organization, with only what the web app reads from the current school (no address, contacts or settings). */
export class MeSchool {
  @ApiProperty() id: string;
  @ApiProperty() organizationId: string;
  @ApiProperty() name: string;
  @ApiProperty() shortName: string;
  @ApiProperty({ type: String, nullable: true }) slug: string | null;
  /** Storage key of the logo. */
  @ApiProperty({ type: String, nullable: true }) logo: string | null;
  /** Signed URL of the logo, or null. */
  @ApiProperty({ type: String, nullable: true }) logoUrl: string | null;
  @ApiProperty({ type: String, nullable: true }) city: string | null;
  /** School year label, e.g. 2026. */
  @ApiProperty() currentYear: number;
  /** IANA timezone, e.g. "America/Panama". */
  @ApiProperty() timezone: string;
  @ApiProperty({ type: String, nullable: true }) primaryColor: string | null;
  @ApiProperty({ type: String, nullable: true }) secondaryColor: string | null;
  @ApiProperty({ type: String, nullable: true }) tertiaryColor: string | null;
  /** STO-001: whether to show *Tienda*; OFF when the school has no store settings. */
  @ApiProperty({ enum: ['OFF', 'DRAFT', 'OPEN', 'PAUSED'] }) storeStatus: $Enums.StoreStatus;
}
