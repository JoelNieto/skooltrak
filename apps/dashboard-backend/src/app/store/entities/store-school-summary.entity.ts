import { $Enums } from '@generated/prisma';

/** One row of Tiendas (FR-STO-001.1). */
export class StoreSchoolSummary {
  schoolId: string;

  name: string;

  shortName: string;

  logoUrl: string | null;

  slug: string | null;

  /** The effective status (BR-STO-001.6): a paused store past its return date reads OPEN. */
  status: $Enums.StoreStatus;

  /** Return date of a paused store. */
  reopensAt: Date | null;

  ordersThisMonth: number;

  openOrders: number;

  /** STO-001-S03: names of the school's managers. */
  managers: string[];
}

export class StoreSchoolStatus {
  schoolId: string;

  status: $Enums.StoreStatus;

  reopensAt?: Date | null;
}

/** FR-STO-001.5 / .7: everything the assistant and Configuración show for one store. */
export class StoreSettingsView {
  schoolId: string;

  /** The school's own name, for headings. */
  schoolName: string;

  status: $Enums.StoreStatus;

  name: string;

  description: string | null;

  slug: string | null;

  /** STO-001-S05: the school's currency, for the prices of the products table. */
  currencyCode: string | null;

  pickupEnabled: boolean;

  pickupLocation: string | null;

  pickupHours: string | null;

  cardEnabled: boolean;

  /** STO-001-S09: guardians with a family account can charge the order to it. */
  chargeToAccountEnabled: boolean;

  /** STO-001-S03: each new order notifies the managers. */
  notifyManagers: boolean;

  /** STO-001-S07: the header shows the school's logo and colour. */
  useSchoolBranding: boolean;

  pauseMessage: string | null;

  reopensAt: Date | null;

  openedAt: Date | null;

  /** BR-STO-001.5: what a DRAFT store still needs before it can open, in Spanish (empty when it can). */
  missing: string[];
}

export class SlugAvailability {
  available: boolean;

  reason?: 'INVALID' | 'TAKEN';
}

/** STO-001-S03: a person who manages (or could manage) a school's store. `email` only for the administration. */
export class StoreManagerPerson {
  userId: string;

  name: string;

  email: string | null;

  role: string | null;
}

/** STO-001-S03 BR .18: the sidebar's *Tienda* item for admins and managers. */
export class StoreBadge {
  /** Stores the caller manages (every school of the organization for admins). */
  schools: number;

  /** Orders still *Nuevo* (`PENDING` or `CONFIRMED`) in those stores. */
  newOrders: number;
}

/** STO-001-S06: what the starter template did. */
export class StoreTemplateResult {
  /** Products created. */
  created: number;

  /** Template products the store already had. */
  skipped: number;
}

/** STO-001-S07: whether the caller will be told when the paused store opens. */
export class StoreReopenState {
  subscribed: boolean;
}
