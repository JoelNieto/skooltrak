import type { StoreStatus } from '../core/store';

/** "8 ene": the day a paused store comes back (STO-001-S02, FR .20). */
export function reopenDay(reopensAt: string | Date): string {
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' }).format(new Date(reopensAt)).replace('.', '');
}

export const STORE_STATUS_LABEL: Record<StoreStatus, string> = {
  OFF: 'Apagada',
  DRAFT: 'Borrador',
  OPEN: 'Abierta',
  PAUSED: 'En pausa',
};
