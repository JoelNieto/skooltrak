import { computed, Service, signal } from '@angular/core';
import type { StoreStatus } from '../core/store';

/** What the storefront knows of the store it is showing (STO-001-S02), set by the store layout. */
export type StorefrontInfo = {
  status: StoreStatus;
  name: string | null;
  description: string | null;
  /** STO-001-S07: how the family gets the order and pays (the header's line). */
  pickupEnabled: boolean;
  /** STO-001-S08: orders can go to the child's classroom ("En su salón"). */
  classroomDeliveryEnabled: boolean;
  cardEnabled: boolean;
  /** The header shows the school's logo and colour (off: a store icon and neutral accents). */
  useSchoolBranding: boolean;
  /** The caller asked to be told when the paused store opens. */
  reopenSubscribed: boolean;
  pickupLocation: string | null;
  pickupHours: string | null;
  pauseMessage: string | null;
  reopensAt: string | null;
};

@Service()
export class Storefront {
  readonly info = signal<StorefrontInfo | null>(null);
  /** STO-001-S03: the caller administers this store or manages its school (the by-link lookup's `canOperate`). */
  readonly canOperate = signal(false);
  /** BR-STO-001.12: students browse but don't buy (the by-link lookup's `canBuy`). */
  readonly canBuy = signal(true);
  /** Adding to the cart and checking out are disabled while the store is paused (FR-STO-001.20). */
  readonly paused = computed(() => this.info()?.status === 'PAUSED');
}
