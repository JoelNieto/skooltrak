import { $Enums, Prisma } from '@generated/prisma';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { randomInt } from 'node:crypto';

/** STO-001-S10 BR .17: the messages of a digital product. */
export const DIGITAL_EVENT_REQUIRED = 'Indica la fecha del evento.';
export const DIGITAL_ONLY_UNICA = 'Un producto digital solo tiene la talla Única.';
export const DIGITAL_TYPE_LOCKED = 'No se puede cambiar el tipo: el producto ya tiene pedidos.';
export const DIGITAL_EVENT_PASSED = 'El evento ya pasó.';
/** STO-001-S10 BR .14: a cart with digital lines can't be paid at pickup. */
export const DIGITAL_PAYMENT_METHOD = 'Las entradas digitales se pagan con tarjeta o cuenta familiar.';

/** The one size of a digital product. */
export const DIGITAL_SIZE = 'Única';

/** Codes avoid look-alikes: no 0/O and no 1/I/L. */
export const TICKET_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TICKET_CODE_LENGTH = 8;

type ProductLike = { fulfillment?: $Enums.StoreFulfillment | null; eventAt?: Date | null };

export const isDigital = (product: ProductLike): boolean => product.fulfillment === 'DIGITAL';

/** A digital product whose event has passed: it can't be added to a cart or bought. */
export const eventEnded = (product: ProductLike, now: Date = new Date()): boolean =>
  isDigital(product) && !!product.eventAt && product.eventAt.getTime() <= now.getTime();

/** 409 when the product is digital and its event has passed. */
export function assertEventOpen(product: ProductLike, now: Date = new Date()): void {
  if (eventEnded(product, now)) throw new ConflictException(DIGITAL_EVENT_PASSED);
}

/**
 * STO-001-S20 BR .10: the event that decides whether a ticket order can still be cancelled: the earliest event date
 * among its ticket lines (null when it has none, or the lines weren't loaded with their product).
 */
export function ticketEventAt(items: { product?: ProductLike | null }[]): Date | null {
  let earliest: Date | null = null;
  for (const item of items) {
    const at = item.product && isDigital(item.product) ? item.product.eventAt : null;
    if (at && (!earliest || at.getTime() < earliest.getTime())) earliest = at;
  }
  return earliest;
}

/** An 8-character code from the allowed alphabet. */
export function newTicketCode(): string {
  let code = '';
  for (let i = 0; i < TICKET_CODE_LENGTH; i++) code += TICKET_ALPHABET[randomInt(0, TICKET_ALPHABET.length)];
  return code;
}

/**
 * The rules of a digital product's shape: it needs an event date and only the size *Única*. Returns the event date
 * to save (null for a physical product, which keeps no date).
 */
export function checkDigitalShape(
  fulfillment: $Enums.StoreFulfillment,
  eventAt: Date | null | undefined,
  sizes: { label: string }[],
): Date | null {
  if (fulfillment !== 'DIGITAL') return null;
  if (!eventAt || Number.isNaN(eventAt.getTime())) throw new BadRequestException(DIGITAL_EVENT_REQUIRED);
  if (sizes.length !== 1 || sizes[0].label.trim().toLowerCase() !== DIGITAL_SIZE.toLowerCase()) {
    throw new BadRequestException(DIGITAL_ONLY_UNICA);
  }
  return eventAt;
}

type TicketTx = Pick<Prisma.TransactionClient, 'storeTicket'>;

/**
 * Issues one code per unit of each line, inside the caller's transaction. A code that already exists in the school
 * (or repeats in this batch) is drawn again, so the unique index never trips.
 */
export async function issueTickets(
  tx: TicketTx,
  schoolId: string,
  lines: { id: string; quantity: number }[],
): Promise<void> {
  const total = lines.reduce((sum, line) => sum + line.quantity, 0);
  if (total <= 0) return;
  const codes = new Set<string>();
  while (codes.size < total) {
    const batch = new Set<string>();
    while (codes.size + batch.size < total) {
      const code = newTicketCode();
      if (!codes.has(code)) batch.add(code);
    }
    const taken = await tx.storeTicket.findMany({
      where: { schoolId, code: { in: [...batch] } },
      select: { code: true },
    });
    const clash = new Set(taken.map((t) => t.code));
    for (const code of batch) if (!clash.has(code)) codes.add(code);
  }
  const pool = [...codes];
  const data = lines.flatMap((line) =>
    Array.from({ length: line.quantity }, () => ({ schoolId, orderItemId: line.id, code: pool.pop() as string })),
  );
  await tx.storeTicket.createMany({ data });
}
