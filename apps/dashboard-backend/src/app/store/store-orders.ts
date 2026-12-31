import { apiError } from '@/auth/errors';
import { $Enums, Prisma } from '@generated/prisma';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { localMidnight, schoolLocalTime } from '../home/home-time';

type Status = $Enums.StoreOrderStatus;

/** STO-001-S04 BR .16: "T-0007", and "T-12345" past 9999. */
export function formatOrderNumber(n: number): string {
  return `T-${String(n).padStart(4, '0')}`;
}

/** A random 4-digit pickup code (BR .16). */
export function newPickupCode(): string {
  return String(randomInt(0, 10_000)).padStart(4, '0');
}

export const CANCEL_REASON_REQUIRED = 'Escribe el motivo de la cancelación.';
export const CANCEL_REASON_MIN = 3;
export const CANCEL_REASON_MAX = 300;

/** The two statuses that read as "Nuevo" on the board. */
export const NEW_STATUSES: Status[] = ['PENDING', 'CONFIRMED'];
const isNew = (s: Status) => NEW_STATUSES.includes(s);

export type BoardStage = 'NEW' | 'PREPARING' | 'READY' | 'DELIVERED_TODAY';
export const BOARD_STAGES: BoardStage[] = ['NEW', 'PREPARING', 'READY', 'DELIVERED_TODAY'];

export type OrderForTransition = {
  status: Status;
  paymentStatus: $Enums.StorePaymentStatus;
  paymentMethod?: $Enums.StorePaymentMethod;
  /** STO-001-S10: a digital order moves with its payment, not by hand. */
  deliveryMethod?: $Enums.StoreDeliveryMethod;
  deliveredAt: Date | null;
  /** STO-001-S20: a ticket order's event (the earliest of its lines); decides whether a delivered one can be cancelled. */
  eventAt?: Date | null;
};

export type TransitionPatch = Pick<
  Prisma.StoreOrderUncheckedUpdateManyInput,
  'status' | 'readyAt' | 'deliveredAt' | 'deliveredById' | 'cancelledAt' | 'cancelledById' | 'cancelReason' | 'paymentStatus'
>;

export type Transition = { kind: 'forward' | 'undo' | 'cancel'; patch: TransitionPatch };

/** What an order can do next, for the board's buttons (BR .9). */
export type OrderActions = {
  forward: Status | null;
  undo: Status | null;
  cancel: boolean;
};

/** Is `at` on the same school day as `now`, on the school's wall clock? */
export function sameSchoolDay(at: Date, now: Date, timezone: string | null | undefined): boolean {
  return schoolLocalTime(at, timezone).date === schoolLocalTime(now, timezone).date;
}

/** BR .9: the one forward step, the one undo and whether it can be cancelled, from the transitions table. */
export function orderActions(order: OrderForTransition, now: Date, timezone: string | null | undefined): OrderActions {
  const { status } = order;
  // STO-001-S10: a digital order is delivered when its codes are issued (on payment): no forward step, no undo.
  // An unpaid one can be cancelled while Nuevo; STO-001-S20 BR .10: a delivered one only until its event starts.
  if (order.deliveryMethod === 'DIGITAL') {
    const eventToCome = !!order.eventAt && order.eventAt.getTime() > now.getTime();
    return { forward: null, undo: null, cancel: isNew(status) || (status === 'DELIVERED' && eventToCome) };
  }
  if (isNew(status)) return { forward: 'PROCESSING', undo: null, cancel: true };
  if (status === 'PROCESSING') {
    return { forward: 'READY', undo: order.paymentStatus === 'PAID' ? 'CONFIRMED' : 'PENDING', cancel: true };
  }
  if (status === 'READY') return { forward: 'DELIVERED', undo: 'PROCESSING', cancel: true };
  if (status === 'DELIVERED') {
    const undoable = !!order.deliveredAt && sameSchoolDay(order.deliveredAt, now, timezone);
    return { forward: null, undo: undoable ? 'READY' : null, cancel: false };
  }
  return { forward: null, undo: null, cancel: false };
}

/**
 * BR .9 / .10: the status change `order` -> `to`, or a 409 when the table doesn't allow it. A cancel needs a
 * reason (400). Pure: the caller applies the patch (and the cancel's stock return) in a transaction.
 */
export function resolveTransition(
  order: OrderForTransition,
  to: Status,
  ctx: { now: Date; timezone: string | null | undefined; userId: string; reason?: string | null },
): Transition {
  const actions = orderActions(order, ctx.now, ctx.timezone);
  const denied = () => new ConflictException(apiError('store.transitionDenied'));

  if (to === 'CANCELLED') {
    if (!actions.cancel) {
      // STO-001-S20 BR .17: a delivered ticket order whose event has started says why.
      if (order.deliveryMethod === 'DIGITAL' && order.status === 'DELIVERED' && order.eventAt) {
        throw new ConflictException(apiError('store.eventPassed'));
      }
      throw denied();
    }
    const reason = (ctx.reason ?? '').trim();
    if (reason.length < CANCEL_REASON_MIN || reason.length > CANCEL_REASON_MAX) {
      throw new BadRequestException(CANCEL_REASON_REQUIRED);
    }
    const patch: TransitionPatch = {
      status: 'CANCELLED',
      cancelledAt: ctx.now,
      cancelledById: ctx.userId,
      cancelReason: reason,
    };
    // BR .10: a paid card order is marked refunded (mock). A family-account order's charge is cancelled (or blocks
    // the cancel when paid) by the caller, in the same transaction (S09).
    if (order.paymentStatus === 'PAID' && (order.paymentMethod ?? 'CARD') === 'CARD') patch.paymentStatus = 'REFUNDED';
    return { kind: 'cancel', patch };
  }
  if (to === actions.forward) {
    if (to === 'DELIVERED') {
      const patch: TransitionPatch = { status: to, deliveredAt: ctx.now, deliveredById: ctx.userId };
      // STO-001-S16 BR .14: a pay-at-pickup order is paid when it's handed over.
      if (order.paymentMethod === 'COUNTER') patch.paymentStatus = 'PAID';
      return { kind: 'forward', patch };
    }
    if (to === 'READY') return { kind: 'forward', patch: { status: to, readyAt: ctx.now } };
    return { kind: 'forward', patch: { status: to } };
  }
  // Undo: either "Nuevo" status asks to go back to Nuevo; the paid state decides which one it is.
  if (actions.undo && (to === actions.undo || (isNew(to) && isNew(actions.undo)))) {
    const target = actions.undo;
    if (order.status === 'DELIVERED') {
      const patch: TransitionPatch = { status: target, deliveredAt: null, deliveredById: null };
      if (order.paymentMethod === 'COUNTER') patch.paymentStatus = 'PENDING';
      return { kind: 'undo', patch };
    }
    if (order.status === 'READY') return { kind: 'undo', patch: { status: target, readyAt: null } };
    return { kind: 'undo', patch: { status: target } };
  }
  throw denied();
}

/**
 * STO-001-S16 BR .10: the buyer's own cancel, no reason. Only while the order is Nuevo; Preparando and Listo
 * answer 409 "en preparación", Entregado and Cancelado the table's 409. A paid card order becomes REFUNDED (mock).
 */
export function resolveBuyerCancel(order: OrderForTransition, ctx: { now: Date; userId: string }): Transition {
  if (!isNew(order.status)) {
    if (order.status === 'PROCESSING' || order.status === 'READY') {
      throw new ConflictException(apiError('store.orderInPreparation'));
    }
    throw new ConflictException(apiError('store.transitionDenied'));
  }
  const patch: TransitionPatch = { status: 'CANCELLED', cancelledAt: ctx.now, cancelledById: ctx.userId };
  if (order.paymentStatus === 'PAID' && (order.paymentMethod ?? 'CARD') === 'CARD') patch.paymentStatus = 'REFUNDED';
  return { kind: 'cancel', patch };
}

/** Where a `DELIVERED_TODAY`, `NEW`... stage of the board starts and ends, as a Prisma filter. */
export function stageWhere(
  stage: BoardStage,
  now: Date,
  timezone: string | null | undefined,
  /** STO-001-S20 FR .10: with the *Digital* filter, the last column is every ticket order whose event is to come. */
  digital = false,
): Prisma.StoreOrderWhereInput {
  switch (stage) {
    case 'NEW':
      return { status: { in: NEW_STATUSES } };
    case 'PREPARING':
      return { status: 'PROCESSING' };
    case 'READY':
      return { status: 'READY' };
    case 'DELIVERED_TODAY': {
      if (digital) {
        return {
          status: 'DELIVERED',
          deliveryMethod: 'DIGITAL',
          items: { every: { product: { eventAt: { gt: now } } } },
        };
      }
      const today = schoolLocalTime(now, timezone).date;
      const start = localMidnight(today, timezone);
      return { status: 'DELIVERED', deliveredAt: { gte: start } };
    }
  }
}

/** `T-0007`, `0007` or `7` as the order number they stand for; null when `q` isn't a number. */
export function parseOrderNumberQuery(q: string): number | null {
  const m = /^\s*(?:t-?)?(\d{1,9})\s*$/i.exec(q);
  return m ? Number(m[1]) : null;
}

type StockTx = Pick<Prisma.TransactionClient, 'storeProductVariant'>;

export type StockLine = {
  variantId: string | null;
  quantity: number;
  /** Names the line when the guard refuses it. */
  label?: string;
};

/**
 * The one place stock moves for orders (BR .10, .11). `take` decrements with a guard (`stock >= quantity`), so two
 * buyers can't drive a size below zero; it answers 409 naming the product and size. `give` returns the units, and
 * skips lines whose variant was deleted (`variantId` null).
 */
export async function moveStock(tx: StockTx, direction: 'take' | 'give', lines: StockLine[]): Promise<void> {
  for (const line of lines) {
    if (!line.variantId) continue;
    if (direction === 'give') {
      // The variant may be gone between the order and now; updateMany tolerates that.
      await tx.storeProductVariant.updateMany({
        where: { id: line.variantId },
        data: { stock: { increment: line.quantity } },
      });
      continue;
    }
    const { count } = await tx.storeProductVariant.updateMany({
      where: { id: line.variantId, stock: { gte: line.quantity } },
      data: { stock: { decrement: line.quantity } },
    });
    if (count === 0) {
      throw new ConflictException(
        line.label ? apiError('store.stockShort', { item: line.label }) : apiError('store.stockShortUnnamed'),
      );
    }
  }
}
