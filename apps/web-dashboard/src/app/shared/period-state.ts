import type { BadgeTone } from '#/ui';

/** ASM-002 BR .1: *Abierto*, *En revisión* and *Cerrado* (a school period as the API reports it). */
export type PeriodState = 'OPEN' | 'IN_REVIEW' | 'CLOSED';

export const PERIOD_STATE: Record<PeriodState, { label: string; tone: BadgeTone }> = {
  OPEN: { label: 'Abierto', tone: 'success' },
  IN_REVIEW: { label: 'En revisión', tone: 'warning' },
  CLOSED: { label: 'Cerrado', tone: 'neutral' },
};

const DAY_MONTH = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const DAY_MONTH_LOCAL = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long' });

/** "5 de julio" for a `YYYY-MM-DD` date (a calendar day, shown as is). */
export function deadlineText(date: string): string {
  return DAY_MONTH.format(new Date(`${date.slice(0, 10)}T00:00:00.000Z`));
}

/** "10 de junio" for the instant a period was closed or reopened, on the viewer's calendar. */
export function momentText(iso: string): string {
  return DAY_MONTH_LOCAL.format(new Date(iso));
}

/** Spanish "Cerrado por {nombre} el {fecha}" (the name may be missing when the user was deleted). */
export function closedByText(closedBy: { name: string } | null | undefined, closedAt: string): string {
  return `Cerrado ${closedBy?.name ? `por ${closedBy.name} ` : ''}el ${momentText(closedAt)}`;
}

/** BR-ASM-002.8: a reopen reason is 3–300 characters once trimmed. */
export const isValidReopenReason = (reason: string | null | undefined): boolean => {
  const length = reason?.trim().length ?? 0;
  return length >= 3 && length <= 300;
};

/** FR-ASM-002.4: whole days, 0 to 60. */
export const isValidGraceDays = (days: unknown): days is number =>
  typeof days === 'number' && Number.isInteger(days) && days >= 0 && days <= 60;

/** The closing actions a period offers (FR-ASM-002.7, .8): close it, or reopen it when closed; its history either way. */
export function closureActionIds(state: PeriodState): string[] {
  return [state === 'CLOSED' ? 'reopen' : 'close', 'history'];
}
