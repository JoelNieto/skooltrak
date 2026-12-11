import { computed, Service, signal } from '@angular/core';
import type { StoreStatus } from '../core/store';

/** What the storefront knows of the store it is showing (STO-001-S02), set by the store layout. */
export type StorefrontInfo = {
  status: StoreStatus;
  name: string | null;
  description: string | null;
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
  /** Adding to the cart and checking out are disabled while the store is paused (FR-STO-001.20). */
  readonly paused = computed(() => this.info()?.status === 'PAUSED');
}
