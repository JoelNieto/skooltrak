import { ChargeSource, Prisma } from '@generated/prisma';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { cents, fromCents } from './charge-status';

/** STO-001-S09 BR .15: what the store's cancel answers when the order's charge already has a payment on it. */
export const STORE_CHARGE_PAID = 'No se puede cancelar: el cargo ya fue pagado.';
/** STO-001-S09: what Finanzas answers when the charge's order was already handed over. */
export const STORE_ORDER_DELIVERED = 'El pedido de este cargo ya fue entregado.';
/** STO-001-S09: the cancel reason of an order whose charge was cancelled in Finanzas. */
export const ORDER_CANCEL_REASON_FINANCE = 'Cargo anulado en Finanzas';
/** STO-001-S09: the cancel reason of a charge whose order the buyer cancelled (a buyer gives no reason). */
export const CHARGE_CANCEL_REASON_BUYER = 'Pedido cancelado por la familia';

type Tx = Pick<
  Prisma.TransactionClient,
  'charge' | 'storeOrder' | 'familyAccount' | 'financeAuditLog' | '$queryRaw' | 'paymentAllocation' | 'creditEntry'
>;

export type StoreChargeInput = {
  organizationId: string;
  schoolId: string;
  accountId: string;
  orderId: string;
  /** `T-0012`. */
  orderLabel: string;
  /** The child's full name, for the description. */
  childName: string;
  total: Prisma.Decimal | number;
  /** The school's current year. */
  year: number;
  /** The order's date. */
  dueDate: Date;
  createdById: string;
};

/** The charge's description (BR .15): `Tienda · T-0012 · Ana Pérez`. */
export function storeChargeDescription(orderLabel: string, childName: string): string {
  return `Tienda · ${orderLabel} · ${childName}`.trim();
}

/**
 * STO-001-S09 BR .15: the STORE_ORDER charge of one order, on the child's account, inside the checkout's transaction.
 * Account-level (`studentId` null), the order total, no discount (BR-FIN-001.8). The account must belong to the
 * school and organization, so a charge can't land on another organization's account.
 */
export async function createStoreCharge(tx: Tx, input: StoreChargeInput): Promise<{ id: string }> {
  const account = await tx.familyAccount.findFirst({
    where: { id: input.accountId, schoolId: input.schoolId, organizationId: input.organizationId },
    select: { id: true },
  });
  if (!account) throw new NotFoundException('Cuenta no encontrada');
  return tx.charge.create({
    data: {
      organizationId: input.organizationId,
      schoolId: input.schoolId,
      accountId: input.accountId,
      studentId: null,
      year: input.year,
      source: ChargeSource.STORE_ORDER,
      description: storeChargeDescription(input.orderLabel, input.childName),
      grossAmount: input.total,
      netAmount: input.total,
      dueDate: input.dueDate,
      createdById: input.createdById,
      storeOrderId: input.orderId,
    },
    select: { id: true },
  });
}

/**
 * STO-001-S09 BR .15: the order's `paymentStatus` follows its charge: PAID once the charge is fully paid, PENDING
 * otherwise (partly paid included). Called inside each finance transaction that moves a charge's `paidAmount`
 * (front-desk payment, family checkout, void). Charges without an order are skipped, and so are orders that are
 * cancelled or weren't charged to the account.
 */
export async function syncStoreOrderPayment(tx: Pick<Tx, 'charge' | 'storeOrder'>, chargeIds: string[]): Promise<void> {
  if (!chargeIds.length) return;
  const charges = await tx.charge.findMany({
    where: { id: { in: chargeIds }, storeOrderId: { not: null } },
    select: { storeOrderId: true, netAmount: true, paidAmount: true, cancelledAt: true },
  });
  for (const charge of charges) {
    if (!charge.storeOrderId) continue;
    const paid = !charge.cancelledAt && cents(charge.paidAmount) >= cents(charge.netAmount);
    await tx.storeOrder.updateMany({
      where: { id: charge.storeOrderId, paymentMethod: 'FAMILY_ACCOUNT', status: { not: 'CANCELLED' } },
      data: { paymentStatus: paid ? 'PAID' : 'PENDING' },
    });
  }
}

/**
 * STO-001-S09 BR .10 / .15: an order is cancelled in the store: its unpaid charge is cancelled with it. A charge with
 * a payment applied blocks the cancel (409): the refund goes through Finanzas. Row-locks the charge so a payment can't
 * land meanwhile. No charge, or one already cancelled, is fine.
 *
 * STO-001-S20 BR .10: with `refundPaid` (a ticket order, cancelled before its event) what was paid on the charge
 * becomes saldo a favor instead of blocking: each live allocation is released (`reversedAt`), the charge's
 * `paidAmount` drops by it, and a credit entry linked to the charge and to the payment adds it to the account's
 * `creditBalance` (the shape `voidPayment` uses, so voiding that payment later still takes the credit back). The
 * unpaid rest is simply cancelled. Answers the amount credited in currency units (0 when nothing was paid).
 */
export async function cancelChargeOfOrder(
  tx: Tx,
  orderId: string,
  reason: string,
  userId: string,
  options: { refundPaid?: boolean } = {},
): Promise<{ credited: number }> {
  const found = await tx.charge.findUnique({ where: { storeOrderId: orderId }, select: { id: true } });
  if (!found) return { credited: 0 };
  await tx.$queryRaw`SELECT "id" FROM "charges" WHERE "id" = ${found.id} FOR UPDATE`;
  const charge = await tx.charge.findUniqueOrThrow({
    where: { id: found.id },
    select: {
      organizationId: true,
      schoolId: true,
      accountId: true,
      description: true,
      cancelledAt: true,
      allocations: { where: { reversedAt: null }, select: { id: true, paymentId: true, amount: true } },
    },
  });
  if (charge.cancelledAt) return { credited: 0 };
  if (charge.allocations.length > 0 && !options.refundPaid) throw new ConflictException(STORE_CHARGE_PAID);
  const now = new Date();
  let credited = 0;
  if (charge.allocations.length > 0) {
    await tx.$queryRaw`SELECT "id" FROM "family_accounts" WHERE "id" = ${charge.accountId} FOR UPDATE`;
    await tx.paymentAllocation.updateMany({
      where: { id: { in: charge.allocations.map((a) => a.id) } },
      data: { reversedAt: now },
    });
    for (const allocation of charge.allocations) {
      const amount = cents(allocation.amount);
      credited += amount;
      await tx.creditEntry.create({
        data: {
          accountId: charge.accountId,
          paymentId: allocation.paymentId,
          chargeId: found.id,
          amount: fromCents(amount),
          reason: `Saldo a favor por el pedido cancelado: ${charge.description}`,
          createdById: userId,
        },
      });
    }
    await tx.charge.update({ where: { id: found.id }, data: { paidAmount: { decrement: fromCents(credited) } } });
    await tx.familyAccount.update({
      where: { id: charge.accountId },
      data: { creditBalance: { increment: fromCents(credited) } },
    });
  }
  await tx.charge.update({
    where: { id: found.id },
    data: { cancelledAt: now, cancelledById: userId, cancelReason: reason },
  });
  await tx.financeAuditLog.create({
    data: {
      organizationId: charge.organizationId,
      schoolId: charge.schoolId,
      actorId: userId,
      action: 'CHARGE_CANCEL',
      entity: 'Charge',
      entityId: found.id,
      payload: { reason, description: charge.description, orderId, ...(credited > 0 ? { credit: fromCents(credited) } : {}) },
    },
  });
  return { credited: fromCents(credited) };
}
