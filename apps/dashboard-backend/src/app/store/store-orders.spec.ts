// The `@/auth` barrel pulls in better-auth's ESM build, which this Jest setup can't parse; serve the guards,
// the Perm enum and the store email templates from source (as store-managers.spec does).
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/email/templates'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/language/language'),
  sendEmail: jest.fn(async () => undefined),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../schools/schools.service', () => ({ SchoolsService: class {}, RESERVED_SLUGS: new Set(['manage']) }));

import { apiError, errorText } from '@/auth/errors';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  notifyStoreOrderCancelled,
  notifyStoreOrderCancelledByBuyer,
  notifyStoreOrderReady,
} from '../notifications/store-notifications';
import {
  formatOrderNumber,
  moveStock,
  orderActions,
  parseOrderNumberQuery,
  resolveTransition,
  sameSchoolDay,
} from './store-orders';
import { sendEmail } from '@/auth';
import { StoreService } from './store.service';

/**
 * STO-001-S04: order numbers, status rules, cancel, guarded stock, the board list and the buyer's notifications.
 * docs/product/slices/STO-001-S04-orders-board.md
 */

const DENIED = errorText('store.transitionDenied');
const NOW = new Date('2026-12-10T15:00:00.000Z');
const base = { paymentStatus: 'PENDING' as const, paymentMethod: 'CARD' as const, deliveredAt: null as Date | null };
const ctx = { now: NOW, timezone: 'America/Panama', userId: 'u-staff' };

describe('Transitions (BR-STO-001.9)', () => {
  const statuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY', 'DELIVERED', 'CANCELLED'] as const;
  const allowed: Record<string, string[]> = {
    PENDING: ['PROCESSING', 'CANCELLED'],
    CONFIRMED: ['PROCESSING', 'CANCELLED'],
    PROCESSING: ['READY', 'PENDING', 'CANCELLED'],
    READY: ['DELIVERED', 'PROCESSING', 'CANCELLED'],
    DELIVERED: ['READY'],
    CANCELLED: [],
  };

  it.each(statuses.flatMap((from) => statuses.map((to) => [from, to] as const)))('%s -> %s', (from, to) => {
    const order = { ...base, status: from, deliveredAt: from === 'DELIVERED' ? NOW : null };
    const ok = allowed[from].includes(to) || (from === 'PROCESSING' && to === 'CONFIRMED');
    const run = () => resolveTransition(order, to, { ...ctx, reason: 'Talla equivocada' });
    if (ok) expect(run).not.toThrow();
    else expect(run).toThrow(new ConflictException(DENIED));
  });

  it('undo from PROCESSING goes back to CONFIRMED when paid and PENDING when not, whichever Nuevo status is asked', () => {
    const paid = { ...base, status: 'PROCESSING' as const, paymentStatus: 'PAID' as const };
    expect(resolveTransition(paid, 'PENDING', ctx).patch.status).toBe('CONFIRMED');
    expect(resolveTransition(paid, 'CONFIRMED', ctx).patch.status).toBe('CONFIRMED');
    const unpaid = { ...base, status: 'PROCESSING' as const };
    expect(resolveTransition(unpaid, 'CONFIRMED', ctx).patch.status).toBe('PENDING');
  });

  it('stamps the step and clears what an undo undoes', () => {
    const ready = resolveTransition({ ...base, status: 'PROCESSING' }, 'READY', ctx);
    expect(ready.patch).toEqual({ status: 'READY', readyAt: NOW });
    const delivered = resolveTransition({ ...base, status: 'READY' }, 'DELIVERED', ctx);
    expect(delivered.patch).toEqual({ status: 'DELIVERED', deliveredAt: NOW, deliveredById: 'u-staff' });
    const undoDelivered = resolveTransition({ ...base, status: 'DELIVERED', deliveredAt: NOW }, 'READY', ctx);
    expect(undoDelivered.patch).toEqual({ status: 'READY', deliveredAt: null, deliveredById: null });
    const undoReady = resolveTransition({ ...base, status: 'READY' }, 'PROCESSING', ctx);
    expect(undoReady.patch).toEqual({ status: 'PROCESSING', readyAt: null });
  });

  it('undoing a delivery works only on the school day it happened, in the school time zone', () => {
    // 2026-12-10 23:30 in Panama (UTC-5) is already 12-11 04:30 UTC.
    const deliveredAt = new Date('2026-12-11T04:30:00.000Z');
    const order = { ...base, status: 'DELIVERED' as const, deliveredAt };
    const sameDayPanama = new Date('2026-12-11T09:00:00.000Z'); // 04:00 12-11 in Panama: next school day
    const stillDayPanama = new Date('2026-12-11T04:59:00.000Z'); // 23:59 12-10 in Panama
    expect(sameSchoolDay(deliveredAt, stillDayPanama, 'America/Panama')).toBe(true);
    expect(orderActions(order, stillDayPanama, 'America/Panama').undo).toBe('READY');
    expect(orderActions(order, sameDayPanama, 'America/Panama').undo).toBeNull();
    expect(() => resolveTransition(order, 'READY', { ...ctx, now: sameDayPanama })).toThrow(DENIED);
    // The same two instants fall on the same day in Tokyo (UTC+9): 13:30 and 18:00 on 12-11.
    expect(orderActions(order, sameDayPanama, 'Asia/Tokyo').undo).toBe('READY');
    expect(orderActions(order, new Date('2026-12-11T15:30:00.000Z'), 'Asia/Tokyo').undo).toBeNull();
  });

  it('DELIVERED (after its day) and CANCELLED are final', () => {
    const old = { ...base, status: 'DELIVERED' as const, deliveredAt: new Date('2026-12-01T12:00:00Z') };
    expect(orderActions(old, NOW, 'America/Panama')).toEqual({ forward: null, undo: null, cancel: false });
    expect(orderActions({ ...base, status: 'CANCELLED' }, NOW, 'America/Panama')).toEqual({
      forward: null,
      undo: null,
      cancel: false,
    });
  });
});

describe('Cancel (BR-STO-001.10)', () => {
  it('needs a reason of 3 to 300 characters (400)', () => {
    const order = { ...base, status: 'PENDING' as const };
    for (const reason of [undefined, '', '  ', 'ab', 'x'.repeat(301)]) {
      expect(() => resolveTransition(order, 'CANCELLED', { ...ctx, reason })).toThrow(
        new BadRequestException('Escribe el motivo de la cancelación.'),
      );
    }
    expect(resolveTransition(order, 'CANCELLED', { ...ctx, reason: ' Talla equivocada ' }).patch).toMatchObject({
      status: 'CANCELLED',
      cancelReason: 'Talla equivocada',
      cancelledAt: NOW,
      cancelledById: 'u-staff',
    });
  });

  it('marks a paid card order REFUNDED, and leaves an unpaid one alone', () => {
    const paid = { ...base, status: 'CONFIRMED' as const, paymentStatus: 'PAID' as const };
    expect(resolveTransition(paid, 'CANCELLED', { ...ctx, reason: 'Sin stock' }).patch.paymentStatus).toBe('REFUNDED');
    const unpaid = { ...base, status: 'PENDING' as const };
    expect(resolveTransition(unpaid, 'CANCELLED', { ...ctx, reason: 'Sin stock' }).patch.paymentStatus).toBeUndefined();
  });

  it('DELIVERED and CANCELLED orders cannot be cancelled (409)', () => {
    for (const status of ['DELIVERED', 'CANCELLED'] as const) {
      expect(() =>
        resolveTransition({ ...base, status, deliveredAt: NOW }, 'CANCELLED', { ...ctx, reason: 'Sin stock' }),
      ).toThrow(new ConflictException(DENIED));
    }
  });
});

describe('Order number and search helpers (BR-STO-001.16)', () => {
  it('formats T-0001 to T-9999 and then T-10000', () => {
    expect(formatOrderNumber(1)).toBe('T-0001');
    expect(formatOrderNumber(7)).toBe('T-0007');
    expect(formatOrderNumber(9999)).toBe('T-9999');
    expect(formatOrderNumber(10000)).toBe('T-10000');
    expect(formatOrderNumber(12345)).toBe('T-12345');
  });

  it('reads T-0007, 0007 and 7 as number 7, and a name as no number', () => {
    expect(parseOrderNumberQuery('T-0007')).toBe(7);
    expect(parseOrderNumberQuery('t0007')).toBe(7);
    expect(parseOrderNumberQuery('0007')).toBe(7);
    expect(parseOrderNumberQuery(' 7 ')).toBe(7);
    expect(parseOrderNumberQuery('Ana')).toBeNull();
  });
});

describe('Guarded stock (BR-STO-001.10, .11)', () => {
  function stockTx(stock: Record<string, number>) {
    return {
      storeProductVariant: {
        updateMany: jest.fn(async ({ where, data }: any) => {
          if (!(where.id in stock)) return { count: 0 };
          if (where.stock?.gte !== undefined && stock[where.id] < where.stock.gte) return { count: 0 };
          const d = data.stock;
          stock[where.id] += d.increment ?? -d.decrement;
          return { count: 1 };
        }),
      },
    };
  }

  it('give returns every line and skips a line whose variant was deleted', async () => {
    const stock = { V1: 4, V2: 0 };
    const tx = stockTx(stock);
    await moveStock(tx as never, 'give', [
      { variantId: 'V1', quantity: 2 },
      { variantId: null, quantity: 5 },
      { variantId: 'V2', quantity: 1 },
    ]);
    expect(stock).toEqual({ V1: 6, V2: 1 });
    expect(tx.storeProductVariant.updateMany).toHaveBeenCalledTimes(2);
  });

  it('take refuses what is not there with 409 naming the product, and never goes below zero', async () => {
    const stock = { V1: 1 };
    const tx = stockTx(stock);
    await moveStock(tx as never, 'take', [{ variantId: 'V1', quantity: 1, label: 'Polo (M)' }]);
    await expect(moveStock(tx as never, 'take', [{ variantId: 'V1', quantity: 1, label: 'Polo (M)' }])).rejects.toThrow(
      new ConflictException(apiError('store.stockShort', { item: 'Polo (M)' })),
    );
    expect(stock.V1).toBe(0);
  });
});

// --- The service, over an in-memory stand-in for the Prisma calls it makes ---

type Order = {
  id: string;
  schoolId: string;
  number: number;
  pickupCode: string;
  userId: string;
  total: number;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  deliveryMethod: string;
  studentId: string | null;
  classGroupName: string | null;
  notes: string | null;
  createdAt: Date;
  readyAt: Date | null;
  deliveredAt: Date | null;
  deliveredById: string | null;
  cancelledAt: Date | null;
  cancelledById: string | null;
  cancelReason: string | null;
  items: { id: string; variantId: string | null; variantLabel: string; quantity: number; productId: string; eventAt?: Date }[];
};

const people: Record<string, { id: string; name: string | null; firstName: string; lastName: string; email: string }> = {
  'u-parent': { id: 'u-parent', name: 'Ángela Pérez', firstName: 'Ángela', lastName: 'Pérez', email: 'angela@x.test' },
  'u-other': { id: 'u-other', name: 'Bruno Díaz', firstName: 'Bruno', lastName: 'Díaz', email: 'bruno@x.test' },
  'u-staff': { id: 'u-staff', name: 'Sofía Secretaría', firstName: 'Sofía', lastName: 'S', email: 's@x.test' },
};

function world() {
  const schools: Record<string, any> = {
    'SCH-A': {
      id: 'SCH-A',
      organizationId: 'org-1',
      organization: { defaultLanguage: 'es' },
      name: 'Colegio A',
      slug: 'a',
      timezone: 'America/Panama',
      currencyCode: 'USD',
      currentYear: 2026,
      storeSettings: {
        status: 'OPEN',
        reopensAt: null,
        name: 'Tienda A',
        pickupEnabled: true,
        pickupLocation: 'Biblioteca',
        pickupHours: '7:30 a 9:00',
        cardEnabled: true,
        notifyManagers: true,
      },
    },
    'SCH-B': {
      id: 'SCH-B',
      organizationId: 'org-1',
      organization: { defaultLanguage: 'es' },
      name: 'Colegio B',
      slug: 'b',
      timezone: 'America/Panama',
      currencyCode: 'USD',
      storeSettings: { status: 'OPEN', reopensAt: null, name: 'Tienda B', pickupEnabled: true },
    },
    'SCH-X': {
      id: 'SCH-X',
      organizationId: 'org-2',
      name: 'Otro',
      slug: 'x',
      timezone: 'America/Panama',
      currencyCode: 'USD',
      storeSettings: { status: 'OPEN', reopensAt: null, name: 'Tienda X', pickupEnabled: true },
    },
  };
  const sequence: Record<string, number> = { 'SCH-A': 0, 'SCH-B': 0, 'SCH-X': 0 };
  const managers = [{ schoolId: 'SCH-A', userId: 'u-staff' }];
  const stock: Record<string, number> = { V1: 4, V2: 1 };
  const variants: Record<string, any> = {
    V1: { id: 'V1', productId: 'P1', label: 'M', get stock() { return stock.V1; }, product: { id: 'P1', name: 'Polo', active: true, price: 10, schoolId: 'SCH-A' } },
    V2: { id: 'V2', productId: 'P1', label: 'L', get stock() { return stock.V2; }, product: { id: 'P1', name: 'Polo', active: true, price: 10, schoolId: 'SCH-A' } },
  };
  const carts: Record<string, { variantId: string; quantity: number; studentId?: string | null }[]> = {
    'u-parent': [],
    'u-other': [],
    'u-teacher': [],
  };
  // STO-001-S08 BR .12: Ana is Ángela's, in SCH-A; Carla is Bruno's.
  const students = [
    { id: 'S-ANA', firstName: 'Ana', fatherName: 'Pérez', schoolId: 'SCH-A', enrollmentStatus: 'ACTIVE', classGroupId: 'G1', classGroup: { name: '7°A' }, parentUserIds: ['u-parent'] },
    { id: 'S-CARLA', firstName: 'Carla', fatherName: 'Díaz', schoolId: 'SCH-A', enrollmentStatus: 'ACTIVE', classGroupId: 'G1', classGroup: { name: '7°A' }, parentUserIds: ['u-other'] },
  ];
  const orders: Order[] = [];
  const notifications: any[] = [];
  // STO-001-S09: the finance side of the family account (charges and their payments).
  const charges: any[] = [];
  let n = 0;
  const add = (o: Partial<Order> & { schoolId: string; number: number }): Order => {
    const row: Order = {
      id: `O${++n}`,
      pickupCode: '4821',
      userId: 'u-parent',
      total: 25,
      status: 'PENDING',
      paymentStatus: 'PENDING',
      paymentMethod: 'CARD',
      deliveryMethod: 'PICKUP',
      studentId: null,
      classGroupName: null,
      notes: null,
      createdAt: new Date(NOW.getTime() - n * 60_000),
      readyAt: null,
      deliveredAt: null,
      deliveredById: null,
      cancelledAt: null,
      cancelledById: null,
      cancelReason: null,
      items: [{ id: `I${n}`, variantId: 'V1', variantLabel: 'M', quantity: 2, productId: 'P1' }],
      ...o,
    };
    orders.push(row);
    sequence[row.schoolId] = Math.max(sequence[row.schoolId], row.number);
    return row;
  };
  const shape = (o: Order) => ({
    ...o,
    user: people[o.userId],
    student: o.studentId
      ? {
          id: o.studentId,
          firstName: students.find((x) => x.id === o.studentId)?.firstName ?? '',
          fatherName: students.find((x) => x.id === o.studentId)?.fatherName ?? '',
        }
      : null,
    deliveredBy: o.deliveredById ? people[o.deliveredById] : null,
    cancelledBy: o.cancelledById ? people[o.cancelledById] : null,
    school: schools[o.schoolId],
  });
  const matches = (o: Order, where: any): boolean => {
    if (typeof where.id === 'string' && where.id !== o.id) return false;
    if (where.id?.in && !where.id.in.includes(o.id)) return false;
    if (where.schoolId && where.schoolId !== o.schoolId) return false;
    if (where.userId && where.userId !== o.userId) return false;
    if (where.school?.organizationId && schools[o.schoolId].organizationId !== where.school.organizationId) return false;
    if (typeof where.status === 'string' && where.status !== o.status) return false;
    if (where.status?.in && !where.status.in.includes(o.status)) return false;
    if (where.deliveryMethod && where.deliveryMethod !== o.deliveryMethod) return false;
    if (typeof where.classGroupName === 'string' && where.classGroupName !== o.classGroupName) return false;
    if (where.classGroupName?.not === null && o.classGroupName === null) return false;
    if (where.deliveredAt?.gte && !(o.deliveredAt && o.deliveredAt >= where.deliveredAt.gte)) return false;
    const upcoming = where.items?.every?.product?.eventAt?.gt;
    if (upcoming && !o.items.every((i) => i.eventAt && i.eventAt > upcoming)) return false;
    return true;
  };
  const sorted = (rows: Order[]) => [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const prisma: any = {
    school: {
      count: jest.fn(async ({ where }: any) =>
        Object.values(schools).filter((s) => s.id === where.id && s.organizationId === where.organizationId).length,
      ),
      findFirst: jest.fn(async ({ where }: any) => {
        const s = schools[where.id];
        return s && s.organizationId === where.organizationId ? s : null;
      }),
      findFirstOrThrow: jest.fn(async ({ where }: any) => {
        const s = schools[where.id];
        if (!s || s.organizationId !== where.organizationId) throw new Error('no school');
        return s;
      }),
    },
    charge: {
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `CH${charges.length + 1}`, allocations: 0, cancelledAt: null, cancelReason: null, ...data };
        charges.push(row);
        return { id: row.id };
      }),
      findUnique: jest.fn(async ({ where }: any) => charges.find((c) => c.storeOrderId === where.storeOrderId) ?? null),
      findUniqueOrThrow: jest.fn(async ({ where }: any) => {
        const c = charges.find((x) => x.id === where.id);
        return { ...c, allocations: Array.from({ length: c.allocations }, (_, i) => ({ id: `al-${i}`, paymentId: `pay-${i}`, amount: 0 })) };
      }),
      update: jest.fn(async ({ where, data }: any) => Object.assign(charges.find((c) => c.id === where.id), data)),
    },
    familyAccount: {
      findFirst: jest.fn(async ({ where }: any) =>
        where.organizationId === 'org-1' && where.schoolId === 'SCH-A' && ['A-FAM', 'A-OTHER'].includes(where.id) ? { id: where.id } : null,
      ),
    },
    financeAuditLog: { create: jest.fn(async () => ({})) },
    storeManager: {
      count: jest.fn(async ({ where }: any) =>
        managers.filter((m) => m.schoolId === where.schoolId && m.userId === where.userId).length,
      ),
    },
    student: {
      findMany: jest.fn(async ({ where }: any) =>
        students.filter(
          (st) =>
            st.schoolId === where.schoolId &&
            st.enrollmentStatus === where.enrollmentStatus &&
            st.parentUserIds.includes(where.parents.some.userId),
        ),
      ),
    },
    parent: {
      count: jest.fn(async ({ where }: any) => (students.some((st) => st.parentUserIds.includes(where.userId)) ? 1 : 0)),
      findMany: jest.fn(async ({ where }: any) =>
        students
          .flatMap((st) => st.parentUserIds)
          .filter((id, i, all) => all.indexOf(id) === i && where.userId.in.includes(id))
          .map((userId) => ({ userId })),
      ),
    },
    storeCartItem: {
      findMany: jest.fn(async ({ where }: any) =>
        (carts[where.userId] ?? []).map((c) => ({ ...c, studentId: c.studentId ?? null, variant: variants[c.variantId] })),
      ),
      deleteMany: jest.fn(async ({ where }: any) => {
        carts[where.userId] = [];
      }),
    },
    storeProductVariant: {
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (!(where.id in stock)) return { count: 0 };
        if (where.stock?.gte !== undefined && stock[where.id] < where.stock.gte) return { count: 0 };
        stock[where.id] += data.stock.increment ?? -data.stock.decrement;
        return { count: 1 };
      }),
    },
    storeOrder: {
      create: jest.fn(async ({ data }: any) => {
        const row = add({
          schoolId: data.schoolId,
          number: data.number,
          pickupCode: data.pickupCode,
          userId: data.userId,
          studentId: data.studentId ?? null,
          deliveryMethod: data.deliveryMethod,
          classGroupName: data.classGroupName ?? null,
          paymentMethod: data.paymentMethod,
          notes: data.notes,
          total: Number(data.total),
          items: data.items.create.map((i: any, k: number) => ({ id: `C${k}`, ...i })),
        });
        return shape(row);
      }),
      findFirst: jest.fn(async ({ where, include }: any) => {
        const o = orders.find((x) => matches(x, where));
        return o ? (include?.user ? shape(o) : { ...o, school: schools[o.schoolId] }) : null;
      }),
      findMany: jest.fn(async ({ where, skip = 0, take, distinct }: any) => {
        let rows = sorted(orders.filter((o) => matches(o, where)));
        if (distinct) rows = rows.filter((o, i) => rows.findIndex((x) => x.classGroupName === o.classGroupName) === i);
        return rows.slice(skip, take === undefined ? undefined : skip + take).map(shape);
      }),
      count: jest.fn(async ({ where }: any) => orders.filter((o) => matches(o, where)).length),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const hit = orders.filter((o) => matches(o, where));
        for (const o of hit) Object.assign(o, data);
        return { count: hit.length };
      }),
      findUnique: jest.fn(async ({ where }: any) => {
        const o = orders.find((x) => x.id === where.id);
        if (!o) return null;
        const school = { ...schools[o.schoolId], storeManagers: managers.filter((m) => m.schoolId === o.schoolId) };
        return { ...shape(o), school, total: o.total, items: o.items.map((i) => ({ quantity: i.quantity })) };
      }),
    },
    notification: { create: jest.fn(async ({ data }: any) => notifications.push(data)) },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
    $executeRaw: jest.fn(async () => 1),
    $queryRaw: jest.fn(async (_s: TemplateStringsArray, ...values: any[]) => {
      const schoolId = values[values.length - 1];
      sequence[schoolId] += 1;
      return [{ orderSequence: sequence[schoolId] }];
    }),
  };
  return { prisma, orders, add, stock, carts, notifications, managers, sequence, variants, students, charges, schools };
}

const request = (user: unknown) => ({ user }) as never;
const admin = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };
const otherAdmin = { userId: 'u-admin2', organizationId: 'org-2', role: 'ORG_ADMIN', permissions: [] as string[] };
const sofia = { userId: 'u-staff', organizationId: 'org-1', role: 'STAFF', permissions: ['VIEW_STORE', 'OPERATE_STORE'] };
const teacherUser = { userId: 'u-teacher', organizationId: 'org-1', role: 'TEACHER', permissions: ['VIEW_STORE'] };
const studentUser = { userId: 'u-student', organizationId: 'org-1', role: 'STUDENT', permissions: ['VIEW_STORE'] };
const parent = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };
const other = { userId: 'u-other', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };

function setup(user: unknown) {
  const w = world();
  const push = { sendToUser: jest.fn(async () => undefined) };
  return { ...w, push, service: new StoreService(w.prisma as never, request(user), push as never) };
}

const toAna = [{ studentId: 'S-ANA', method: 'PICKUP' }];
const toCarla = [{ studentId: 'S-CARLA', method: 'PICKUP' }];

describe('Checkout numbers, pickup code and guarded stock (BR-STO-001.11, .16)', () => {
  it('two checkouts at once in one school get consecutive numbers, and each school numbers on its own', async () => {
    const w = setup(parent);
    w.carts['u-parent'] = [{ variantId: 'V1', quantity: 1, studentId: 'S-ANA' }];
    const first = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: toAna } as never);
    w.carts['u-parent'] = [{ variantId: 'V1', quantity: 1, studentId: 'S-ANA' }];
    const second = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: toAna } as never);
    expect([first.orders[0].number, second.orders[0].number]).toEqual([1, 2]);
    expect(second.orders[0].numberLabel).toBe('T-0002');
    // Another school keeps its own sequence.
    w.students.push({ ...w.students[0], id: 'S-ANA-B', schoolId: 'SCH-B' });
    w.carts['u-parent'] = [{ variantId: 'V1', quantity: 1, studentId: 'S-ANA-B' }];
    w.variants['V1'].product.schoolId = 'SCH-B';
    const b = await w.service.checkout({
      schoolId: 'SCH-B',
      paymentMethod: 'CARD',
      deliveries: [{ studentId: 'S-ANA-B', method: 'PICKUP' }],
    } as never);
    expect(b.orders[0].number).toBe(1);
    expect(w.stock.V1).toBe(1);
  });

  it('gives every order a 4-digit pickup code, hidden from the buyer until READY', async () => {
    const w = setup(parent);
    w.carts['u-parent'] = [{ variantId: 'V1', quantity: 1, studentId: 'S-ANA' }];
    const order = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: toAna } as never);
    expect(w.orders[0].pickupCode).toMatch(/^\d{4}$/);
    expect(order.orders[0].pickupCode).toBeNull();
  });

  it('the last unit bought twice at once: one passes, the other gets 409 and stock stays at 0', async () => {
    const w = setup(parent);
    w.carts['u-parent'] = [{ variantId: 'V2', quantity: 1, studentId: 'S-ANA' }];
    w.carts['u-other'] = [{ variantId: 'V2', quantity: 1, studentId: 'S-CARLA' }];
    const buyer2 = new StoreService(w.prisma as never, request(other));
    const results = await Promise.allSettled([
      w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: toAna } as never),
      buyer2.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: toCarla } as never),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(failed.reason).toBeInstanceOf(ConflictException);
    expect(failed.reason.message).toBe(errorText('store.stockShort', { item: 'Polo (L)' }));
    expect(w.stock.V2).toBe(0);
  });

  it('the pre-check also answers 409 (it was 403)', async () => {
    const w = setup(parent);
    w.carts['u-parent'] = [{ variantId: 'V2', quantity: 3, studentId: 'S-ANA' }];
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: toAna } as never)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('Pickup code visibility and order access (BR-STO-001.16, .8)', () => {
  it('a guardian\'s order without a child is not "Mí" (forSelf false), a teacher\'s own order is', async () => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 1, status: 'PENDING' });
    await expect(w.service.storeOrder(o.id)).resolves.toMatchObject({ studentName: null, forSelf: false });
    const w2 = setup(teacherUser);
    w2.add({ schoolId: 'SCH-A', number: 1, status: 'PENDING', userId: 'u-teacher' });
    await expect(w2.service.myOrders('SCH-A')).resolves.toMatchObject([{ studentName: null, forSelf: true }]);
  });

  it('the back office reads the own-purchase flag: a teacher\'s order is "Para sí", a pre-S08 parent order is not', async () => {
    const w = setup(sofia);
    const teacher = w.add({ schoolId: 'SCH-A', number: 1, userId: 'u-staff' });
    const old = w.add({ schoolId: 'SCH-A', number: 2, userId: 'u-parent' });
    const ana = w.add({ schoolId: 'SCH-A', number: 3, userId: 'u-parent', studentId: 'S-ANA' });
    await expect(w.service.storeOrder(teacher.id)).resolves.toMatchObject({ forSelf: true, studentLastName: null });
    await expect(w.service.storeOrder(old.id)).resolves.toMatchObject({ forSelf: false });
    await expect(w.service.storeOrder(ana.id)).resolves.toMatchObject({ forSelf: false, studentName: 'Ana', studentLastName: 'Pérez' });
  });

  it('a classroom order never shows its code to the buyer (S08), but the back office still sees it', async () => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 1, status: 'READY', deliveryMethod: 'CLASSROOM', studentId: 'S-ANA', classGroupName: '7°A' });
    await expect(w.service.storeOrder(o.id)).resolves.toMatchObject({
      pickupCode: null,
      studentName: 'Ana',
      classGroupName: '7°A',
      deliveryMethod: 'CLASSROOM',
    });
    const [mine] = await w.service.myOrders('SCH-A');
    expect(mine.pickupCode).toBeNull();
    const back = new StoreService(w.prisma as never, request(sofia));
    await expect(back.storeOrder(o.id)).resolves.toMatchObject({ pickupCode: '4821' });
  });

  it('the buyer sees the code only while READY; managers and admins always', async () => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 1, status: 'PENDING' });
    await expect(w.service.storeOrder(o.id)).resolves.toMatchObject({ pickupCode: null, numberLabel: 'T-0001' });
    o.status = 'READY';
    await expect(w.service.storeOrder(o.id)).resolves.toMatchObject({ pickupCode: '4821' });
    const [mine] = await w.service.myOrders('SCH-A');
    expect(mine.pickupCode).toBe('4821');
    o.status = 'DELIVERED';
    await expect(w.service.storeOrder(o.id)).resolves.toMatchObject({ pickupCode: null });
    o.status = 'CANCELLED';
    expect((await w.service.myOrders('SCH-A'))[0].pickupCode).toBeNull();

    for (const user of [sofia, admin]) {
      const s = new StoreService(w.prisma as never, request(user));
      for (const status of ['PENDING', 'DELIVERED']) {
        o.status = status;
        await expect(s.storeOrder(o.id)).resolves.toMatchObject({ pickupCode: '4821', buyer: { name: 'Ángela Pérez' } });
      }
    }
  });

  it("a manager reads the school's orders; school B, another organization and other buyers are refused (403)", async () => {
    const w = setup(sofia);
    const a = w.add({ schoolId: 'SCH-A', number: 1 });
    const b = w.add({ schoolId: 'SCH-B', number: 1 });
    await expect(w.service.storeOrder(a.id)).resolves.toMatchObject({ id: a.id });
    await expect(w.service.storeOrder(b.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(w.service.storeOrdersAdmin('SCH-B', 'NEW')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(w.service.updateOrderStatus({ orderId: b.id, status: 'PROCESSING' } as never)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const outsider = new StoreService(w.prisma as never, request(otherAdmin));
    await expect(outsider.storeOrdersAdmin('SCH-A', 'NEW')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(outsider.updateOrderStatus({ orderId: a.id, status: 'PROCESSING' } as never)).rejects.toThrow();
    const stranger = new StoreService(w.prisma as never, request(other));
    await expect(stranger.storeOrder(a.id)).rejects.toBeInstanceOf(ForbiddenException);
    const buyer = new StoreService(w.prisma as never, request(parent));
    await expect(buyer.storeOrder(a.id)).resolves.toMatchObject({ id: a.id });
  });
});

describe('Board list (FR-STO-001.10)', () => {
  it('splits the four stages and leaves cancelled orders off', async () => {
    const w = setup(sofia);
    w.add({ schoolId: 'SCH-A', number: 1, status: 'PENDING' });
    w.add({ schoolId: 'SCH-A', number: 2, status: 'CONFIRMED' });
    w.add({ schoolId: 'SCH-A', number: 3, status: 'PROCESSING' });
    w.add({ schoolId: 'SCH-A', number: 4, status: 'READY', readyAt: NOW });
    w.add({ schoolId: 'SCH-A', number: 5, status: 'DELIVERED', deliveredAt: new Date() });
    w.add({ schoolId: 'SCH-A', number: 6, status: 'DELIVERED', deliveredAt: new Date(Date.now() - 3 * 86_400_000) });
    w.add({ schoolId: 'SCH-A', number: 7, status: 'CANCELLED' });
    const numbers = async (stage: any) => (await w.service.storeOrdersAdmin('SCH-A', stage)).items.map((i) => i.number).sort();
    expect(await numbers('NEW')).toEqual([1, 2]);
    expect(await numbers('PREPARING')).toEqual([3]);
    expect(await numbers('READY')).toEqual([4]);
    expect(await numbers('DELIVERED_TODAY')).toEqual([5]);
  });

  it('each card carries the number, the buyer, the article count and the total', async () => {
    const w = setup(sofia);
    w.add({ schoolId: 'SCH-A', number: 7 });
    const { items, total } = await w.service.storeOrdersAdmin('SCH-A', 'NEW');
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({
      numberLabel: 'T-0007',
      buyer: { id: 'u-parent', name: 'Ángela Pérez' },
      itemCount: 2,
      status: 'PENDING',
    });
  });

  it('q finds by number in any form and by buyer name ignoring case and accents', async () => {
    const w = setup(sofia);
    w.add({ schoolId: 'SCH-A', number: 1 });
    w.add({ schoolId: 'SCH-A', number: 2, userId: 'u-other' });
    const find = async (q: string) => (await w.service.storeOrdersAdmin('SCH-A', 'NEW', q)).items.map((i) => i.number);
    expect(await find('0002')).toEqual([2]);
    expect(await find('T-0001')).toEqual([1]);
    expect(await find('2')).toEqual([2]);
    expect(await find('angela')).toEqual([1]);
    expect(await find('BRUNO diaz')).toEqual([2]);
    expect(await find('zzz')).toEqual([]);
  });

  it('pages 50 at a time with the total', async () => {
    const w = setup(sofia);
    for (let i = 1; i <= 55; i++) w.add({ schoolId: 'SCH-A', number: i });
    const first = await w.service.storeOrdersAdmin('SCH-A', 'NEW');
    expect(first.items).toHaveLength(50);
    expect(first.total).toBe(55);
    const next = await w.service.storeOrdersAdmin('SCH-A', 'NEW', undefined, 50);
    expect(next.items).toHaveLength(5);
    const searched = await w.service.storeOrdersAdmin('SCH-A', 'NEW', 'angela', 50);
    expect(searched).toMatchObject({ total: 55 });
    expect(searched.items).toHaveLength(5);
  });

  it('cards carry the child, the group snapshot, the delivery and the own-purchase flag', async () => {
    const w = setup(sofia);
    w.add({ schoolId: 'SCH-A', number: 1, studentId: 'S-ANA', deliveryMethod: 'CLASSROOM', classGroupName: '7°A' });
    w.add({ schoolId: 'SCH-A', number: 2, userId: 'u-parent' });
    w.add({ schoolId: 'SCH-A', number: 3, userId: 'u-staff' });
    const { items } = await w.service.storeOrdersAdmin('SCH-A', 'NEW');
    const by = (n: number) => items.find((i) => i.number === n);
    expect(by(1)).toMatchObject({
      child: { id: 'S-ANA', firstName: 'Ana', lastName: 'Pérez' },
      classGroupName: '7°A',
      deliveryMethod: 'CLASSROOM',
      forSelf: false,
    });
    // A parent's order from before S08 has no child and isn't an own purchase; a staff member's is.
    expect(by(2)).toMatchObject({ child: null, forSelf: false });
    expect(by(3)).toMatchObject({ child: null, forSelf: true });
  });

  describe('delivery and group filters, search by child (FR .10)', () => {
    const fill = () => {
      const w = setup(sofia);
      w.add({ schoolId: 'SCH-A', number: 1, studentId: 'S-ANA', deliveryMethod: 'CLASSROOM', classGroupName: '7°A' });
      w.add({ schoolId: 'SCH-A', number: 2, studentId: 'S-CARLA', userId: 'u-other', classGroupName: '7°A' });
      w.add({ schoolId: 'SCH-A', number: 3 });
      w.add({ schoolId: 'SCH-A', number: 4, status: 'READY', readyAt: NOW, studentId: 'S-ANA', deliveryMethod: 'CLASSROOM', classGroupName: '7°A' });
      w.add({ schoolId: 'SCH-B', number: 1, classGroupName: '9°Z' });
      return w;
    };
    const numbers = async (w: ReturnType<typeof fill>, stage: any, q?: string, filters?: any) =>
      (await w.service.storeOrdersAdmin('SCH-A', stage, q, 0, 50, filters)).items.map((i) => i.number).sort();

    it('delivery and group apply to each stage, its total and the search', async () => {
      const w = fill();
      expect(await numbers(w, 'NEW', undefined, { delivery: 'CLASSROOM' })).toEqual([1]);
      expect(await numbers(w, 'NEW', undefined, { delivery: 'PICKUP' })).toEqual([2, 3]);
      expect(await numbers(w, 'NEW', undefined, { group: '7°A' })).toEqual([1, 2]);
      expect(await numbers(w, 'NEW', undefined, { delivery: 'PICKUP', group: '7°A' })).toEqual([2]);
      expect(await numbers(w, 'READY', undefined, { delivery: 'CLASSROOM' })).toEqual([4]);
      expect(await numbers(w, 'READY', undefined, { delivery: 'PICKUP' })).toEqual([]);
      const filtered = await w.service.storeOrdersAdmin('SCH-A', 'NEW', undefined, 0, 50, { delivery: 'PICKUP' });
      expect(filtered.total).toBe(2);
      expect(await numbers(w, 'NEW', 'ana', { group: '7°A' })).toEqual([1]);
      expect((await w.service.storeOrdersAdmin('SCH-A', 'NEW', 'ana', 0, 50, { group: '7°A' })).total).toBe(1);
    });

    it('S20: delivery=DIGITAL lists unpaid ticket orders under Nuevo and, in the last column, every delivered one whose event is to come, any day', async () => {
      const w = fill();
      const day = 24 * 3600 * 1000;
      // eventAt is relative to the real clock: the list filters it against `new Date()`, not NOW.
      const realNow = Date.now();
      const ticket = (number: number, o: Record<string, unknown> = {}) =>
        w.add({
          schoolId: 'SCH-A',
          number,
          deliveryMethod: 'DIGITAL',
          status: 'DELIVERED',
          deliveredAt: new Date(NOW.getTime() - 3 * day),
          items: [{ id: `T${number}`, variantId: 'V1', variantLabel: 'Única', quantity: 2, productId: 'P2', eventAt: new Date(realNow + 7 * day) }],
          ...o,
        });
      ticket(10);
      ticket(11, { deliveredAt: NOW });
      ticket(12, { items: [{ id: 'T12', variantId: 'V1', variantLabel: 'Única', quantity: 1, productId: 'P2', eventAt: new Date(realNow - day) }] });
      ticket(13, { status: 'PENDING', deliveredAt: null });
      expect(await numbers(w, 'DELIVERED_TODAY', undefined, { delivery: 'DIGITAL' })).toEqual([10, 11]);
      expect(await numbers(w, 'NEW', undefined, { delivery: 'DIGITAL' })).toEqual([13]);
      expect(await numbers(w, 'DELIVERED_TODAY', 'perez', { delivery: 'DIGITAL', group: '7°A' })).toEqual([]);
      // Without the filter the last column is unchanged: an order delivered days ago is not in it.
      expect(await numbers(w, 'DELIVERED_TODAY')).not.toContain(10);
    });

    it('a group of another school matches nothing; a wrong delivery is 400', async () => {
      const w = fill();
      expect(await numbers(w, 'NEW', undefined, { group: '9°Z' })).toEqual([]);
      await expect(w.service.storeOrdersAdmin('SCH-A', 'NEW', undefined, 0, 50, { delivery: 'DRONE' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("q matches the child's first or last name, ignoring case and accents", async () => {
      const w = fill();
      expect(await numbers(w, 'NEW', 'ANA')).toEqual([1]);
      expect(await numbers(w, 'NEW', 'carla')).toEqual([2]);
      expect(await numbers(w, 'NEW', 'diaz')).toEqual([2]);
      expect(await numbers(w, 'NEW', 'perez')).toEqual([1, 3]);
    });

    it('the group list comes from this school\'s snapshots, in name order, and is operator-only for that school', async () => {
      const w = fill();
      w.add({ schoolId: 'SCH-A', number: 5, classGroupName: '6°B' });
      await expect(w.service.storeOrderGroups('SCH-A')).resolves.toEqual(['6°B', '7°A']);
      await expect(w.service.storeOrderGroups('SCH-B')).rejects.toBeInstanceOf(ForbiddenException);
      const outsider = new StoreService(w.prisma as never, request(otherAdmin));
      await expect(outsider.storeOrderGroups('SCH-A')).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  it('refuses an unknown stage with 400', async () => {
    const w = setup(sofia);
    await expect(w.service.storeOrdersAdmin('SCH-A', 'ALL' as never)).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Classroom delivery list (FR-STO-001.10, STO-001-S18)', () => {
  const line = (name: string, label: string | null, quantity: number) => ({
    id: `L-${name}`,
    variantId: null,
    variantLabel: label,
    quantity,
    productId: 'P1',
    product: { name },
  });
  const ready = { status: 'READY', readyAt: NOW, deliveryMethod: 'CLASSROOM' } as const;
  const fill = () => {
    const w = setup(sofia);
    w.add({ schoolId: 'SCH-A', number: 1, ...ready, studentId: 'S-ANA', classGroupName: '7°A', notes: 'Sin bolsa', items: [line('Polo', 'M', 2), line('Gorra', null, 1)] as never });
    w.add({ schoolId: 'SCH-A', number: 2, ...ready, studentId: 'S-CARLA', userId: 'u-other', classGroupName: '7°A', items: [line('Polo', 'L', 1)] as never });
    w.add({ schoolId: 'SCH-A', number: 3, ...ready, studentId: 'S-ANA', classGroupName: '6°B', items: [line('Polo', 'M', 1)] as never });
    // Left out: pickup, not ready, another school, no group.
    w.add({ schoolId: 'SCH-A', number: 4, status: 'READY', readyAt: NOW, deliveryMethod: 'PICKUP', studentId: 'S-ANA', classGroupName: '7°A' });
    w.add({ schoolId: 'SCH-A', number: 5, status: 'PROCESSING', deliveryMethod: 'CLASSROOM', studentId: 'S-ANA', classGroupName: '7°A' });
    w.add({ schoolId: 'SCH-B', number: 1, ...ready, studentId: 'S-ANA', classGroupName: '7°A' });
    w.add({ schoolId: 'SCH-A', number: 6, ...ready, classGroupName: null });
    return w;
  };

  it('holds only READY classroom orders of the school, by group name, then surname and first name', async () => {
    const w = fill();
    const list = await w.service.classroomList('SCH-A');
    expect(list.total).toBe(3);
    expect(list.groups.map((g) => g.name)).toEqual(['6°B', '7°A']);
    expect(list.groups[1].orders.map((o) => o.childLastName)).toEqual(['Díaz', 'Pérez']);
    expect(list.groups[1].orders[1]).toMatchObject({
      numberLabel: 'T-0001',
      childFirstName: 'Ana',
      notes: 'Sin bolsa',
      items: [
        { quantity: 2, productName: 'Polo', variantLabel: 'M' },
        { quantity: 1, productName: 'Gorra', variantLabel: null },
      ],
    });
  });

  it('sorts by first name when surnames match', async () => {
    const w = fill();
    w.add({ schoolId: 'SCH-A', number: 7, ...ready, studentId: 'S-ANA', classGroupName: '7°A' });
    const [, g7] = (await w.service.classroomList('SCH-A')).groups;
    expect(g7.orders.map((o) => o.number)).toEqual([2, 1, 7]);
  });

  it('narrows by group and by search (number, buyer, child; accents folded)', async () => {
    const w = fill();
    expect((await w.service.classroomList('SCH-A', '6°B')).groups.map((g) => g.name)).toEqual(['6°B']);
    expect((await w.service.classroomList('SCH-A', '8°A')).groups).toEqual([]);
    const names = async (q: string, g?: string) =>
      (await w.service.classroomList('SCH-A', g, q)).groups.flatMap((x) => x.orders.map((o) => o.number));
    expect(await names('carla')).toEqual([2]);
    expect((await names('PEREZ')).sort()).toEqual([1, 3]);
    expect(await names('0002')).toEqual([2]);
    expect(await names('bruno')).toEqual([2]);
    expect(await names('perez', '7°A')).toEqual([1]);
  });

  it('has no row cap', async () => {
    const w = setup(sofia);
    for (let i = 1; i <= 120; i++) w.add({ schoolId: 'SCH-A', number: i, ...ready, studentId: 'S-ANA', classGroupName: '7°A' });
    expect((await w.service.classroomList('SCH-A')).groups[0].orders).toHaveLength(120);
  });

  it('refuses another school, another organization and a buyer (403)', async () => {
    const w = fill();
    await expect(w.service.classroomList('SCH-B')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(new StoreService(w.prisma as never, request(otherAdmin)).classroomList('SCH-A')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(new StoreService(w.prisma as never, request(parent)).classroomList('SCH-A')).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('Status change through the service (BR-STO-001.9, .10; FR .10, .11)', () => {
  it('moves forward, notifies the buyer when READY, and undoes', async () => {
    const w = setup(sofia);
    const o = w.add({ schoolId: 'SCH-A', number: 7, status: 'PROCESSING' });
    const ready = await w.service.updateOrderStatus({ orderId: o.id, status: 'READY' } as never);
    expect(ready).toMatchObject({ status: 'READY', pickupCode: '4821', actions: { forward: 'DELIVERED' } });
    expect(o.readyAt).toBeInstanceOf(Date);
    await new Promise((r) => setImmediate(r));
    expect(w.notifications).toHaveLength(1);
    expect(w.notifications[0]).toMatchObject({
      recipientId: 'u-parent',
      type: 'STORE_ORDER_READY',
      title: 'Tu pedido T-0007 está listo',
      message: 'Retíralo en Biblioteca · 7:30 a 9:00. Código de retiro: 4821',
      relatedId: o.id,
    });
    expect(w.push.sendToUser).toHaveBeenCalledWith('u-parent', expect.objectContaining({ urgency: 'ROUTINE' }));
    await w.service.updateOrderStatus({ orderId: o.id, status: 'PROCESSING' } as never);
    expect(o).toMatchObject({ status: 'PROCESSING', readyAt: null });
  });

  it('answers 409 for a step the table refuses', async () => {
    const w = setup(sofia);
    const o = w.add({ schoolId: 'SCH-A', number: 1, status: 'DELIVERED', deliveredAt: new Date(Date.now() - 3 * 86_400_000) });
    await expect(w.service.updateOrderStatus({ orderId: o.id, status: 'PROCESSING' } as never)).rejects.toThrow(
      new ConflictException(DENIED),
    );
    await expect(w.service.updateOrderStatus({ orderId: o.id, status: 'READY' } as never)).rejects.toThrow(DENIED);
  });

  it('a stale status (someone else moved it first) answers 409 and changes nothing', async () => {
    const w = setup(sofia);
    const o = w.add({ schoolId: 'SCH-A', number: 1, status: 'PENDING' });
    w.prisma.storeOrder.updateMany.mockImplementationOnce(async () => ({ count: 0 }));
    await expect(w.service.updateOrderStatus({ orderId: o.id, status: 'PROCESSING' } as never)).rejects.toThrow(DENIED);
  });

  it('cancel needs the reason, returns the stock of every line, refunds a paid card order and notifies the buyer', async () => {
    const w = setup(sofia);
    const o = w.add({
      schoolId: 'SCH-A',
      number: 2,
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
      items: [
        { id: 'I1', variantId: 'V1', variantLabel: 'M', quantity: 2, productId: 'P1' },
        { id: 'I2', variantId: null, variantLabel: 'XL', quantity: 3, productId: 'P1' },
      ],
    });
    await expect(w.service.updateOrderStatus({ orderId: o.id, status: 'CANCELLED' } as never)).rejects.toThrow(
      new BadRequestException('Escribe el motivo de la cancelación.'),
    );
    expect(w.stock.V1).toBe(4);
    const done = await w.service.updateOrderStatus({
      orderId: o.id,
      status: 'CANCELLED',
      reason: 'Talla equivocada',
    } as never);
    expect(done).toMatchObject({
      status: 'CANCELLED',
      paymentStatus: 'REFUNDED',
      cancelReason: 'Talla equivocada',
      cancelledByName: 'Sofía Secretaría',
      pickupCode: '4821',
    });
    expect(w.stock.V1).toBe(6);
    expect(w.notifications[0]).toMatchObject({
      type: 'STORE_ORDER_CANCELLED',
      title: 'Pedido T-0002 cancelado',
      message: 'Motivo: Talla equivocada. El inventario volvió a la tienda.',
    });
    await expect(
      w.service.updateOrderStatus({ orderId: o.id, status: 'CANCELLED', reason: 'Otra vez' } as never),
    ).rejects.toThrow(DENIED);
  });

  it('a failing notification never fails the status change', async () => {
    const w = setup(sofia);
    const o = w.add({ schoolId: 'SCH-A', number: 1, status: 'PROCESSING' });
    w.prisma.storeOrder.findUnique.mockImplementationOnce(async () => {
      throw new Error('db down');
    });
    await expect(w.service.updateOrderStatus({ orderId: o.id, status: 'READY' } as never)).resolves.toMatchObject({
      status: 'READY',
    });
  });

  it('paying never moves an order the school already worked on, and a cancelled one stays cancelled', async () => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 1, status: 'CANCELLED' });
    w.prisma.storeOrder.update = jest.fn(async ({ data }: any) => ({ ...shapeFor(o), ...data }));
    function shapeFor(x: Order) {
      return { ...x, user: people[x.userId], school: { timezone: null, currencyCode: null, storeSettings: null } };
    }
    await expect(w.service.processPayment({ orderIds: [o.id] } as never)).rejects.toThrow(errorText('store.orderNotPayable'));
    o.status = 'PROCESSING';
    await w.service.processPayment({ orderIds: [o.id] } as never);
    expect(w.prisma.storeOrder.update.mock.calls[0][0].data).toEqual({ paymentStatus: 'PAID' });
  });
});

describe('Buyer notifications (FR-STO-001.11)', () => {
  it('emails the buyer in their language, not in that of the manager who marks it ready @BR-LOC-001.4', async () => {
    const w = setup(sofia);
    const o = w.add({ schoolId: 'SCH-A', number: 1, status: 'PROCESSING' });
    const send = jest.mocked(sendEmail);
    send.mockClear();
    Object.assign(people['u-staff'], { language: 'en' });
    Object.assign(people['u-parent'], { language: 'es' });
    try {
      await w.service.updateOrderStatus({ orderId: o.id, status: 'READY' } as never);
    } finally {
      delete (people['u-staff'] as { language?: string }).language;
      delete (people['u-parent'] as { language?: string }).language;
    }
    expect(send.mock.calls.map(([m]) => [m.to, m.subject])).toEqual([['angela@x.test', 'Tu pedido T-0001 está listo']]);
  });

  it('ready and cancelled create one row, one push and one email for the buyer', async () => {
    const w = setup(sofia);
    const o = w.add({ schoolId: 'SCH-A', number: 1, status: 'READY', cancelReason: 'Talla equivocada' });
    const email = jest.fn(async (_m: any) => undefined);
    const push = { sendToUser: jest.fn(async () => undefined) };
    await expect(notifyStoreOrderReady(w.prisma as never, o.id, { push, email })).resolves.toBe(true);
    await expect(notifyStoreOrderCancelled(w.prisma as never, o.id, { push, email })).resolves.toBe(true);
    expect(w.notifications.map((n) => n.type)).toEqual(['STORE_ORDER_READY', 'STORE_ORDER_CANCELLED']);
    expect(push.sendToUser).toHaveBeenCalledTimes(2);
    expect(email).toHaveBeenCalledTimes(2);
    expect(email.mock.calls[0][0]).toMatchObject({ to: 'angela@x.test', subject: 'Tu pedido T-0001 está listo' });
    expect((email.mock.calls[0][0] as any).html).toContain('4821');
    expect(email.mock.calls[1][0]).toMatchObject({ subject: 'Pedido T-0001 cancelado' });
  });

  it('says "en la tienda" when the store has no place, and survives a failing email or push', async () => {
    const w = setup(sofia);
    const o = w.add({ schoolId: 'SCH-B', number: 1, status: 'READY' });
    const email = jest.fn(async () => {
      throw new Error('resend down');
    });
    const push = {
      sendToUser: jest.fn(async () => {
        throw new Error('fcm down');
      }),
    };
    await expect(notifyStoreOrderReady(w.prisma as never, o.id, { push, email })).resolves.toBe(true);
    expect(w.notifications[0].message).toBe('Retíralo en la tienda. Código de retiro: 4821');
  });

  it('a classroom order says it goes to the classroom, with no pickup code (S08 FR .11)', async () => {
    const w = setup(sofia);
    const o = w.add({
      schoolId: 'SCH-A',
      number: 12,
      status: 'READY',
      deliveryMethod: 'CLASSROOM',
      studentId: 'S-ANA',
      classGroupName: '7°A E2E',
    });
    const email = jest.fn(async (_m: any) => undefined);
    const push = { sendToUser: jest.fn(async () => undefined) };
    await expect(notifyStoreOrderReady(w.prisma as never, o.id, { push, email })).resolves.toBe(true);
    expect(w.notifications[0]).toMatchObject({
      type: 'STORE_ORDER_READY',
      message: 'El pedido T-0012 de Ana va a su salón (7°A E2E).',
    });
    expect(w.notifications[0].message).not.toContain('4821');
    expect(push.sendToUser.mock.calls[0]).toBeDefined();
    const sent = email.mock.calls[0][0] as any;
    expect(sent.subject).toBe('El pedido T-0012 de Ana va a su salón');
    expect(sent.html).toContain('7°A E2E');
    expect(sent.html).not.toContain('4821');
  });

  it('does nothing for an order that no longer exists', async () => {
    const w = setup(sofia);
    await expect(notifyStoreOrderReady(w.prisma as never, 'nope')).resolves.toBe(false);
  });
});

describe('Payment methods and the note (BR-STO-001.14; S16)', () => {
  const NO_METHOD = errorText('store.noPaymentMethod');
  const cardOff = (w: ReturnType<typeof setup>) => {
    w.prisma.school.findFirst.mockImplementation(async ({ where }: any) => ({
      ...(where.id === 'SCH-A' ? { storeSettings: { status: 'OPEN', reopensAt: null, cardEnabled: false } } : null),
    }));
  };

  it.each([
    ['a guardian with card on', parent, true, ['CARD']],
    ['a guardian with card off', parent, false, ['COUNTER']],
    ['a teacher with card on', teacherUser, true, ['CARD', 'COUNTER']],
    ['a teacher with card off', teacherUser, false, ['COUNTER']],
    ['staff with card on', sofia, true, ['CARD', 'COUNTER']],
    ['staff with card off', sofia, false, ['COUNTER']],
  ])('offers %s: %j', async (_name, user, card, methods) => {
    const w = setup(user);
    if (!card) cardOff(w);
    await expect(w.service.checkoutOptions('SCH-A')).resolves.toMatchObject({ methods });
  });

  it('a student gets 403 on the options and on checkout', async () => {
    const w = setup(studentUser);
    await expect(w.service.checkoutOptions('SCH-A')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD' } as never)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('refuses a method that is not offered, and a body without one (409), and takes no stock', async () => {
    const w = setup(parent);
    w.carts['u-parent'] = [{ variantId: 'V1', quantity: 1, studentId: 'S-ANA' }];
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'COUNTER' } as never)).rejects.toThrow(
      new ConflictException(NO_METHOD),
    );
    await expect(w.service.checkout({ schoolId: 'SCH-A' } as never)).rejects.toThrow(new ConflictException(NO_METHOD));
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'FAMILY_ACCOUNT' } as never)).rejects.toThrow(
      NO_METHOD,
    );
    expect(w.stock.V1).toBe(4);
    expect(w.orders).toHaveLength(0);
    cardOff(w);
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD' } as never)).rejects.toThrow(NO_METHOD);
  });

  it('creates the order with the chosen method', async () => {
    const w = setup(teacherUser);
    w.carts['u-teacher'] = [{ variantId: 'V1', quantity: 1 }];
    const order = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'COUNTER', deliveries: [{ studentId: null, method: 'PICKUP' }] } as never);
    expect(order.orders[0]).toMatchObject({ paymentMethod: 'COUNTER', paymentStatus: 'PENDING', status: 'PENDING' });
  });

  it('keeps the note trimmed up to 300 characters, empty as null, and refuses a longer one (400)', async () => {
    const w = setup(parent);
    const place = async (notes?: string) => {
      w.carts['u-parent'] = [{ variantId: 'V1', quantity: 1, studentId: 'S-ANA' }];
      return w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', notes, deliveries: toAna } as never);
    };
    const noteOf = async (notes?: string) => (await place(notes)).orders[0].notes;
    await expect(noteOf('  Talla para 4.º grado  ')).resolves.toBe('Talla para 4.º grado');
    await expect(noteOf('   ')).resolves.toBeNull();
    await expect(noteOf(undefined)).resolves.toBeNull();
    await expect(noteOf(` ${'x'.repeat(300)} `)).resolves.toBe('x'.repeat(300));
    await expect(place('x'.repeat(301))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('delivering a pay-at-pickup order marks it paid, and undoing the delivery puts it back to PENDING', () => {
    const counter = { ...base, paymentMethod: 'COUNTER' as const, status: 'READY' as const };
    const delivered = resolveTransition(counter, 'DELIVERED', ctx);
    expect(delivered.patch).toEqual({ status: 'DELIVERED', deliveredAt: NOW, deliveredById: 'u-staff', paymentStatus: 'PAID' });
    const undone = resolveTransition(
      { ...counter, status: 'DELIVERED', paymentStatus: 'PAID', deliveredAt: NOW },
      'READY',
      ctx,
    );
    expect(undone.patch).toEqual({ status: 'READY', deliveredAt: null, deliveredById: null, paymentStatus: 'PENDING' });
    // A card order's payment is untouched by delivery.
    expect(resolveTransition({ ...base, status: 'READY' }, 'DELIVERED', ctx).patch.paymentStatus).toBeUndefined();
  });
});

describe('Buyer cancel (BR-STO-001.10; S16)', () => {
  it.each(['PENDING', 'CONFIRMED'])('cancels a %s order: stock back, no reason, buyer stamped', async (status) => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 3, status });
    const done = await w.service.cancelMyOrder(o.id);
    expect(done).toMatchObject({ status: 'CANCELLED', cancelledById: 'u-parent', paymentStatus: 'PENDING' });
    expect(o.cancelledAt).toBeInstanceOf(Date);
    expect(w.stock.V1).toBe(6);
  });

  it('marks a paid card order REFUNDED', async () => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 3, status: 'CONFIRMED', paymentStatus: 'PAID' });
    await expect(w.service.cancelMyOrder(o.id)).resolves.toMatchObject({ paymentStatus: 'REFUNDED' });
  });

  it.each([
    ['PROCESSING', errorText('store.orderInPreparation')],
    ['READY', errorText('store.orderInPreparation')],
    ['DELIVERED', DENIED],
    ['CANCELLED', DENIED],
  ])('refuses a %s order with 409 "%s" and leaves the stock', async (status, message) => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 3, status });
    await expect(w.service.cancelMyOrder(o.id)).rejects.toThrow(new ConflictException(message));
    expect(w.stock.V1).toBe(4);
    expect(o.status).toBe(status);
  });

  it("another buyer's order and an unknown one are 404; a student is 403", async () => {
    const w = setup(parent);
    const mine = w.add({ schoolId: 'SCH-A', number: 3, userId: 'u-other' });
    await expect(w.service.cancelMyOrder(mine.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(w.service.cancelMyOrder('nope')).rejects.toBeInstanceOf(NotFoundException);
    const s = setup(studentUser);
    const o = s.add({ schoolId: 'SCH-A', number: 1, userId: 'u-student' });
    await expect(s.service.cancelMyOrder(o.id)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('works while the store is paused', async () => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 3 });
    w.prisma.school.findFirst.mockImplementation(async () => ({ storeSettings: { status: 'PAUSED', reopensAt: null } }));
    await expect(w.service.cancelMyOrder(o.id)).resolves.toMatchObject({ status: 'CANCELLED' });
  });

  it('a concurrent status change wins: the guarded update finds nothing and the stock stays', async () => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 3 });
    w.prisma.storeOrder.updateMany.mockImplementationOnce(async () => ({ count: 0 }));
    await expect(w.service.cancelMyOrder(o.id)).rejects.toThrow(new ConflictException(DENIED));
    expect(w.stock.V1).toBe(4);
  });

  it('tells the store managers in-app only when notifyManagers is on, and not the buyer', async () => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 12 });
    await w.service.cancelMyOrder(o.id);
    expect(w.notifications).toEqual([
      expect.objectContaining({
        recipientId: 'u-staff',
        type: 'STORE_ORDER_CANCELLED_BY_BUYER',
        message: 'La familia canceló el pedido T-0012.',
        relatedId: o.id,
      }),
    ]);
    expect(w.push.sendToUser).not.toHaveBeenCalled();

    const quiet = setup(parent);
    quiet.prisma.storeOrder.findUnique.mockImplementationOnce(async () => ({
      id: 'O1',
      number: 1,
      school: { organizationId: 'org-1', storeSettings: { name: 'T', notifyManagers: false }, storeManagers: [{ userId: 'u-staff' }] },
    }));
    await expect(notifyStoreOrderCancelledByBuyer(quiet.prisma as never, 'O1')).resolves.toBe(0);
    expect(quiet.notifications).toHaveLength(0);
  });

  it('a failing manager notice never fails the cancel', async () => {
    const w = setup(parent);
    const o = w.add({ schoolId: 'SCH-A', number: 3 });
    w.prisma.storeOrder.findUnique.mockImplementationOnce(async () => {
      throw new Error('db down');
    });
    await expect(w.service.cancelMyOrder(o.id)).resolves.toMatchObject({ status: 'CANCELLED' });
  });
});


/** STO-001-S09: charge to the family account. */
describe('Charge to the family account (BR-STO-001.14, .15, .10; S09)', () => {
  const FAMILY = { chargeToAccountEnabled: true };
  const withFamily = (user: unknown, accounts: Record<string, string> = { 'S-ANA': 'A-FAM', 'S-BETO': 'A-FAM' }) => {
    const w = setup(user);
    w.schools['SCH-A'].storeSettings = { ...w.schools['SCH-A'].storeSettings, ...FAMILY };
    w.students.push({
      id: 'S-BETO',
      firstName: 'Beto',
      fatherName: 'Pérez',
      schoolId: 'SCH-A',
      enrollmentStatus: 'ACTIVE',
      classGroupId: 'G1',
      classGroup: { name: '7°A' },
      parentUserIds: ['u-parent'],
    });
    const finance = { accountsOf: jest.fn(async (_s: string, ids: string[]) => new Map(ids.filter((i) => accounts[i]).map((i) => [i, accounts[i]]))) };
    const service = new StoreService(w.prisma as never, request(user), w.push as never, undefined, finance as never);
    return { ...w, service, finance };
  };
  const bothChildren = [
    { studentId: 'S-ANA', method: 'PICKUP' },
    { studentId: 'S-BETO', method: 'PICKUP' },
  ];
  const cartBoth = (w: { carts: Record<string, any[]> }) => {
    w.carts['u-parent'] = [
      { variantId: 'V1', quantity: 1, studentId: 'S-ANA' },
      { variantId: 'V1', quantity: 2, studentId: 'S-BETO' },
    ];
  };

  it('offers the family account first to a guardian when every child of the cart has an account', async () => {
    const w = withFamily(parent);
    cartBoth(w);
    await expect(w.service.checkoutOptions('SCH-A')).resolves.toMatchObject({
      methods: ['FAMILY_ACCOUNT', 'CARD'],
      familyAccountUnavailable: null,
    });
    expect(w.finance.accountsOf).toHaveBeenCalledWith('SCH-A', ['S-ANA', 'S-BETO']);
  });

  it('does not offer it when a child has no account, and names the child', async () => {
    const w = withFamily(parent, { 'S-ANA': 'A-FAM' });
    cartBoth(w);
    await expect(w.service.checkoutOptions('SCH-A')).resolves.toMatchObject({
      methods: ['CARD'],
      familyAccountUnavailable: 'Cuenta familiar no está disponible: Beto Pérez no tiene cuenta en este colegio.',
    });
    // And checkout answers 409 with the same reason, taking no stock.
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'FAMILY_ACCOUNT', deliveries: bothChildren } as never)).rejects.toThrow(
      new ConflictException('Cuenta familiar no está disponible: Beto Pérez no tiene cuenta en este colegio.'),
    );
    expect(w.stock.V1).toBe(4);
    expect(w.charges).toHaveLength(0);
  });

  it('is off by default, and never offered to teachers or staff', async () => {
    const off = setup(parent);
    off.carts['u-parent'] = [{ variantId: 'V1', quantity: 1, studentId: 'S-ANA' }];
    await expect(off.service.checkoutOptions('SCH-A')).resolves.toMatchObject({ methods: ['CARD'], familyAccountUnavailable: null });
    for (const user of [teacherUser, sofia]) {
      const w = withFamily(user);
      const options = await w.service.checkoutOptions('SCH-A');
      expect(options.methods).not.toContain('FAMILY_ACCOUNT');
      expect(options.methods).toContain('COUNTER');
    }
  });

  it('offers pay at pickup to a guardian only when neither card nor the family account applies', async () => {
    const w = withFamily(parent);
    w.schools['SCH-A'].storeSettings.cardEnabled = false;
    cartBoth(w);
    await expect(w.service.checkoutOptions('SCH-A')).resolves.toMatchObject({ methods: ['FAMILY_ACCOUNT'] });
    const missing = withFamily(parent, {});
    missing.schools['SCH-A'].storeSettings.cardEnabled = false;
    cartBoth(missing);
    await expect(missing.service.checkoutOptions('SCH-A')).resolves.toMatchObject({ methods: ['COUNTER'] });
  });

  it('creates one charge per order on the child account, in the checkout transaction', async () => {
    const w = withFamily(parent, { 'S-ANA': 'A-FAM', 'S-BETO': 'A-OTHER' });
    cartBoth(w);
    const { orders } = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'FAMILY_ACCOUNT', deliveries: bothChildren } as never);
    expect(orders.map((o) => [o.numberLabel, o.paymentMethod, o.paymentStatus])).toEqual([
      ['T-0001', 'FAMILY_ACCOUNT', 'PENDING'],
      ['T-0002', 'FAMILY_ACCOUNT', 'PENDING'],
    ]);
    expect(w.charges).toEqual([
      expect.objectContaining({
        organizationId: 'org-1',
        schoolId: 'SCH-A',
        accountId: 'A-FAM',
        studentId: null,
        source: 'STORE_ORDER',
        description: 'Tienda · T-0001 · Ana Pérez',
        grossAmount: 10,
        netAmount: 10,
        year: 2026,
        storeOrderId: orders[0].id,
        createdById: 'u-parent',
      }),
      expect.objectContaining({ accountId: 'A-OTHER', description: 'Tienda · T-0002 · Beto Pérez', netAmount: 20, storeOrderId: orders[1].id }),
    ]);
    expect(w.charges[0].dueDate.toISOString().slice(0, 10)).toBe(new Date(orders[0].createdAt).toLocaleDateString('en-CA', { timeZone: 'America/Panama' }));
    expect(w.stock.V1).toBe(1);
  });

  it('a stock failure creates no charge', async () => {
    const w = withFamily(parent);
    w.carts['u-parent'] = [
      { variantId: 'V1', quantity: 3, studentId: 'S-ANA' },
      { variantId: 'V1', quantity: 3, studentId: 'S-BETO' },
    ];
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'FAMILY_ACCOUNT', deliveries: bothChildren } as never)).rejects.toBeInstanceOf(ConflictException);
    expect(w.charges).toHaveLength(0);
    expect(w.orders).toHaveLength(0);
  });

  it("a charge can't land on another organization's account", async () => {
    const w = withFamily(parent, { 'S-ANA': 'A-FOREIGN' });
    w.carts['u-parent'] = [{ variantId: 'V1', quantity: 1, studentId: 'S-ANA' }];
    await expect(
      w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'FAMILY_ACCOUNT', deliveries: toAna } as never),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(w.charges).toHaveLength(0);
  });

  const placed = async (w: ReturnType<typeof withFamily>) => {
    cartBoth(w);
    const { orders } = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'FAMILY_ACCOUNT', deliveries: bothChildren } as never);
    return orders;
  };

  it('the buyer cancelling a Nuevo order cancels its unpaid charge and puts the stock back', async () => {
    const w = withFamily(parent);
    const [ana] = await placed(w);
    await w.service.cancelMyOrder(ana.id);
    expect(w.charges[0]).toMatchObject({ cancelledAt: expect.any(Date), cancelledById: 'u-parent', cancelReason: 'Pedido cancelado por la familia' });
    expect(w.charges[1].cancelledAt).toBeNull();
    expect(w.stock.V1).toBe(2);
  });

  it('a manager cancelling carries the reason to the charge; a paid charge refuses with 409', async () => {
    const w = withFamily(parent);
    const [ana, beto] = await placed(w);
    const manager = new StoreService(w.prisma as never, request(admin));
    await manager.updateOrderStatus({ orderId: beto.id, status: 'CANCELLED', reason: 'Sin stock real' } as never);
    expect(w.charges[1]).toMatchObject({ cancelReason: 'Sin stock real', cancelledById: 'u-admin' });

    w.charges[0].allocations = 1;
    await expect(manager.updateOrderStatus({ orderId: ana.id, status: 'CANCELLED', reason: 'Sin stock real' } as never)).rejects.toThrow(
      new ConflictException('No se puede cancelar: el cargo ya fue pagado.'),
    );
    expect(w.charges[0].cancelledAt).toBeNull();
  });

  it('an unpaid family-account order is delivered normally and stays PENDING', () => {
    const order = { ...base, paymentMethod: 'FAMILY_ACCOUNT' as const, status: 'READY' as const };
    expect(resolveTransition(order, 'DELIVERED', ctx).patch).toEqual({ status: 'DELIVERED', deliveredAt: NOW, deliveredById: 'u-staff' });
  });
});
