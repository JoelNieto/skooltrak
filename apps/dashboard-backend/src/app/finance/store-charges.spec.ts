import { apiError } from '@/auth/errors';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@generated/prisma';
import { cancelChargeOfOrder, createStoreCharge, storeChargeDescription, syncStoreOrderPayment } from './store-charges';

/** STO-001-S09: the finance helpers the store calls, against an in-memory stand-in for the transaction. */
const d = (n: number) => new Prisma.Decimal(n);

describe('storeChargeDescription', () => {
  it('names the order and the child', () => {
    expect(storeChargeDescription('T-0012', 'Ana Pérez')).toBe('Tienda · T-0012 · Ana Pérez');
  });
});

describe('createStoreCharge (BR .15)', () => {
  const input = {
    organizationId: 'org-1',
    schoolId: 'SCH1',
    accountId: 'A1',
    orderId: 'ORD-1',
    orderLabel: 'T-0012',
    childName: 'Ana Pérez',
    total: d(35),
    year: 2026,
    dueDate: new Date('2026-12-13T00:00:00Z'),
    createdById: 'u-parent',
  };

  it('writes an account-level STORE_ORDER charge for the order total, linked to the order', async () => {
    const tx = {
      familyAccount: { findFirst: jest.fn().mockResolvedValue({ id: 'A1' }) },
      charge: { create: jest.fn().mockResolvedValue({ id: 'ch-1' }) },
    };
    await expect(createStoreCharge(tx as never, input)).resolves.toEqual({ id: 'ch-1' });
    expect(tx.familyAccount.findFirst).toHaveBeenCalledWith({
      where: { id: 'A1', schoolId: 'SCH1', organizationId: 'org-1' },
      select: { id: true },
    });
    expect(tx.charge.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org-1',
        schoolId: 'SCH1',
        accountId: 'A1',
        studentId: null,
        year: 2026,
        source: 'STORE_ORDER',
        description: 'Tienda · T-0012 · Ana Pérez',
        grossAmount: input.total,
        netAmount: input.total,
        dueDate: input.dueDate,
        createdById: 'u-parent',
        storeOrderId: 'ORD-1',
      },
      select: { id: true },
    });
  });

  it("refuses an account of another school or organization", async () => {
    const tx = { familyAccount: { findFirst: jest.fn().mockResolvedValue(null) }, charge: { create: jest.fn() } };
    await expect(createStoreCharge(tx as never, input)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.charge.create).not.toHaveBeenCalled();
  });
});

describe('syncStoreOrderPayment (BR .15)', () => {
  const run = async (charge: { netAmount: number; paidAmount: number; cancelledAt?: Date | null }) => {
    const tx = {
      charge: { findMany: jest.fn().mockResolvedValue([{ storeOrderId: 'ORD-1', cancelledAt: null, ...charge, netAmount: d(charge.netAmount), paidAmount: d(charge.paidAmount) }]) },
      storeOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    await syncStoreOrderPayment(tx as never, ['ch-1']);
    return tx;
  };

  it.each([
    ['fully paid', { netAmount: 35, paidAmount: 35 }, 'PAID'],
    ['partly paid', { netAmount: 35, paidAmount: 10 }, 'PENDING'],
    ['unpaid again after a void', { netAmount: 35, paidAmount: 0 }, 'PENDING'],
  ])('%s sets the order %s', async (_name, charge, status) => {
    const tx = await run(charge);
    expect(tx.storeOrder.updateMany).toHaveBeenCalledWith({
      where: { id: 'ORD-1', paymentMethod: 'FAMILY_ACCOUNT', status: { not: 'CANCELLED' } },
      data: { paymentStatus: status },
    });
  });

  it('only reads charges that have an order, and does nothing for an empty list', async () => {
    const tx = await run({ netAmount: 1, paidAmount: 1 });
    expect(tx.charge.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['ch-1'] }, storeOrderId: { not: null } } }));
    const empty = { charge: { findMany: jest.fn() }, storeOrder: { updateMany: jest.fn() } };
    await syncStoreOrderPayment(empty as never, []);
    expect(empty.charge.findMany).not.toHaveBeenCalled();
  });
});

describe('cancelChargeOfOrder (BR .10)', () => {
  type Alloc = { id: string; paymentId: string; amount: Prisma.Decimal };
  function setup(o: { charge?: boolean; cancelledAt?: Date | null; allocations?: Alloc[] } = {}) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      charge: {
        findUnique: jest.fn().mockResolvedValue(o.charge === false ? null : { id: 'ch-1' }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          organizationId: 'org-1',
          schoolId: 'SCH1',
          accountId: 'A1',
          description: 'Tienda · T-0012 · Ana Pérez',
          cancelledAt: o.cancelledAt ?? null,
          allocations: o.allocations ?? [],
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      paymentAllocation: { updateMany: jest.fn().mockResolvedValue({}) },
      creditEntry: { create: jest.fn().mockResolvedValue({}) },
      familyAccount: { update: jest.fn().mockResolvedValue({}) },
      financeAuditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    return tx;
  }
  const paid = (...amounts: number[]): Alloc[] => amounts.map((n, i) => ({ id: `al-${i}`, paymentId: `pay-${i}`, amount: d(n) }));

  it('cancels the unpaid charge with the reason, under a row lock, with an audit entry', async () => {
    const tx = setup();
    await expect(cancelChargeOfOrder(tx as never, 'ORD-1', 'Sin stock', 'u-admin')).resolves.toEqual({ credited: 0 });
    expect((tx.$queryRaw.mock.calls[0][0] as TemplateStringsArray).join('?')).toContain('FOR UPDATE');
    expect(tx.charge.update).toHaveBeenCalledWith({
      where: { id: 'ch-1' },
      data: { cancelledAt: expect.any(Date), cancelledById: 'u-admin', cancelReason: 'Sin stock' },
    });
    expect(tx.creditEntry.create).not.toHaveBeenCalled();
    expect(tx.financeAuditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'CHARGE_CANCEL', entityId: 'ch-1' }) });
  });

  it('refuses with 409 when a payment is applied, and changes nothing', async () => {
    const tx = setup({ allocations: paid(5) });
    await expect(cancelChargeOfOrder(tx as never, 'ORD-1', 'x', 'u')).rejects.toThrow(new ConflictException(apiError('store.chargePaid')));
    expect(tx.charge.update).not.toHaveBeenCalled();
    expect(tx.creditEntry.create).not.toHaveBeenCalled();
  });

  it('S20: refundPaid releases the allocation and turns what was paid into saldo a favor linked to the charge', async () => {
    const tx = setup({ allocations: paid(35) });
    await expect(cancelChargeOfOrder(tx as never, 'ORD-1', 'La familia no asistirá', 'u-admin', { refundPaid: true })).resolves.toEqual({
      credited: 35,
    });
    expect(tx.paymentAllocation.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['al-0'] } },
      data: { reversedAt: expect.any(Date) },
    });
    expect(tx.creditEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ accountId: 'A1', chargeId: 'ch-1', paymentId: 'pay-0', amount: 35, createdById: 'u-admin' }),
    });
    expect(tx.familyAccount.update).toHaveBeenCalledWith({ where: { id: 'A1' }, data: { creditBalance: { increment: 35 } } });
    expect(tx.charge.update).toHaveBeenCalledWith({ where: { id: 'ch-1' }, data: { paidAmount: { decrement: 35 } } });
    expect(tx.charge.update).toHaveBeenCalledWith({
      where: { id: 'ch-1' },
      data: { cancelledAt: expect.any(Date), cancelledById: 'u-admin', cancelReason: 'La familia no asistirá' },
    });
    expect(tx.financeAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ payload: expect.objectContaining({ credit: 35 }) }),
    });
  });

  it('S20: a charge paid in part credits only what was paid, across payments; the unpaid rest is just cancelled', async () => {
    const tx = setup({ allocations: paid(10, 5.5) });
    await expect(cancelChargeOfOrder(tx as never, 'ORD-1', 'x', 'u', { refundPaid: true })).resolves.toEqual({ credited: 15.5 });
    expect(tx.creditEntry.create).toHaveBeenCalledTimes(2);
    expect(tx.familyAccount.update).toHaveBeenCalledWith({ where: { id: 'A1' }, data: { creditBalance: { increment: 15.5 } } });
    expect(tx.charge.update).toHaveBeenCalledWith({ where: { id: 'ch-1' }, data: { paidAmount: { decrement: 15.5 } } });
  });

  it('S20: refundPaid on an unpaid charge only cancels it', async () => {
    const tx = setup();
    await expect(cancelChargeOfOrder(tx as never, 'ORD-1', 'x', 'u', { refundPaid: true })).resolves.toEqual({ credited: 0 });
    expect(tx.paymentAllocation.updateMany).not.toHaveBeenCalled();
    expect(tx.familyAccount.update).not.toHaveBeenCalled();
  });

  it('is a no-op for an order without a charge or with one already cancelled', async () => {
    const none = setup({ charge: false });
    await cancelChargeOfOrder(none as never, 'ORD-1', 'x', 'u');
    expect(none.charge.update).not.toHaveBeenCalled();
    const done = setup({ cancelledAt: new Date() });
    await cancelChargeOfOrder(done as never, 'ORD-1', 'x', 'u');
    expect(done.charge.update).not.toHaveBeenCalled();
  });
});
