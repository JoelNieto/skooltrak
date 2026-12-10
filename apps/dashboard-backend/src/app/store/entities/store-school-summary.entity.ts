import { $Enums } from '@generated/prisma';

/** One row of Tiendas (FR-STO-001.1). */
export class StoreSchoolSummary {
  schoolId: string;

  name: string;

  shortName: string;

  logoUrl: string | null;

  slug: string | null;

  status: $Enums.StoreStatus;

  ordersThisMonth: number;

  openOrders: number;
}

export class StoreSchoolStatus {
  schoolId: string;

  status: $Enums.StoreStatus;
}
