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
jest.mock('../finance/store-charges', () => ({
  ...jest.requireActual('../finance/store-charges'),
  createStoreCharge: jest.fn(async () => ({ id: 'CH1' })),
  cancelChargeOfOrder: jest.fn(async () => ({ credited: 0 })),
}));
jest.mock('../notifications/store-notifications', () => ({
  notifyStoreOrderNew: jest.fn(async () => 1),
  notifyStoreOrderReady: jest.fn(async () => true),
  notifyStoreOrderCancelled: jest.fn(async () => true),
  notifyStoreOrderCancelledByBuyer: jest.fn(async () => 1),
  notifyStoreTicketsReady: jest.fn(async () => true),
  notifyStoreTicketsVoided: jest.fn(async () => true),
}));

import { apiError, errorText } from '@/auth/errors';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { cancelChargeOfOrder, createStoreCharge } from '../finance/store-charges';
import {
  notifyStoreOrderCancelled,
  notifyStoreOrderNew,
  notifyStoreTicketsReady,
  notifyStoreTicketsVoided,
} from '../notifications/store-notifications';
import { paymentMethodsFor } from './store-access';
import { catalogFlags } from './store-catalog';
import {
  assertEventOpen,
  checkDigitalShape,
  DIGITAL_EVENT_REQUIRED,
  DIGITAL_ONLY_UNICA,
  DIGITAL_TYPE_LOCKED,
  issueTickets,
  newTicketCode,
  TICKET_ALPHABET,
  ticketEventAt,
} from './store-digital';
import { orderActions, resolveBuyerCancel, resolveTransition } from './store-orders';
import { StoreService } from './store.service';

/**
 * STO-001-S10: digital products, their event date, the checkout split, the payment methods and the ticket codes.
 * docs/product/slices/STO-001-S10-digital-products.md
 */

const FUTURE = new Date(Date.now() + 7 * 24 * 3600 * 1000);
const PAST = new Date(Date.now() - 24 * 3600 * 1000);
type Row = Record<string, any>;

describe('Ticket codes (BR-STO-001.17)', () => {
  it('are 8 characters from an alphabet with no 0/O or 1/I/L', () => {
    expect(TICKET_ALPHABET).not.toMatch(/[01OIL]/);
    for (let i = 0; i < 200; i++) expect(newTicketCode()).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
  });

  function ticketTx(existing: string[] = []) {
    const rows: { schoolId: string; orderItemId: string; code: string }[] = [];
    return {
      rows,
      storeTicket: {
        findMany: jest.fn(async ({ where }: any) =>
          where.code.in.filter((c: string) => existing.includes(c)).map((code: string) => ({ code })),
        ),
        createMany: jest.fn(async ({ data }: any) => {
          rows.push(...data);
        }),
      },
    };
  }

  it('issues one per unit, all different, for the order item and its school', async () => {
    const tx = ticketTx();
    await issueTickets(tx as never, 'SCH-A', [
      { id: 'I1', quantity: 2 },
      { id: 'I2', quantity: 3 },
    ]);
    expect(tx.rows).toHaveLength(5);
    expect(new Set(tx.rows.map((r) => r.code)).size).toBe(5);
    expect(tx.rows.filter((r) => r.orderItemId === 'I1')).toHaveLength(2);
    expect(tx.rows.every((r) => r.schoolId === 'SCH-A')).toBe(true);
  });

  it('draws again when a code already exists in the school', async () => {
    const taken = Array.from({ length: 3 }, () => newTicketCode());
    const tx = ticketTx(taken);
    await issueTickets(tx as never, 'SCH-A', [{ id: 'I1', quantity: 4 }]);
    expect(tx.rows).toHaveLength(4);
    expect(tx.rows.some((r) => taken.includes(r.code))).toBe(false);
  });

  it('issues nothing for zero units', async () => {
    const tx = ticketTx();
    await issueTickets(tx as never, 'SCH-A', []);
    expect(tx.storeTicket.createMany).not.toHaveBeenCalled();
  });
});

describe('A digital product needs a date and only Única (BR-STO-001.17)', () => {
  it('saves a physical product with no date', () => {
    expect(checkDigitalShape('PICKUP', FUTURE, [{ label: 'M' }])).toBeNull();
  });

  it('refuses a digital one without a date, or with other sizes (400)', () => {
    expect(() => checkDigitalShape('DIGITAL', null, [{ label: 'Única' }])).toThrow(new BadRequestException(DIGITAL_EVENT_REQUIRED));
    expect(() => checkDigitalShape('DIGITAL', FUTURE, [{ label: 'M' }])).toThrow(new BadRequestException(DIGITAL_ONLY_UNICA));
    expect(() => checkDigitalShape('DIGITAL', FUTURE, [{ label: 'Única' }, { label: 'M' }])).toThrow(DIGITAL_ONLY_UNICA);
    expect(checkDigitalShape('DIGITAL', FUTURE, [{ label: ' única ' }])).toBe(FUTURE);
  });

  it('answers 409 for an event that has passed, and not for one that has not', () => {
    expect(() => assertEventOpen({ fulfillment: 'DIGITAL', eventAt: PAST })).toThrow(new ConflictException(apiError('store.eventPassed')));
    expect(() => assertEventOpen({ fulfillment: 'DIGITAL', eventAt: FUTURE })).not.toThrow();
    expect(() => assertEventOpen({ fulfillment: 'PICKUP', eventAt: null })).not.toThrow();
  });

  it('the catalog says the event ended, and the sold-out rule still applies', () => {
    const variants = [{ label: 'Única', stock: 0 }];
    expect(catalogFlags({ firstVisibleAt: null, variants, fulfillment: 'DIGITAL', eventAt: PAST })).toMatchObject({ eventEnded: true, soldOut: true });
    expect(catalogFlags({ firstVisibleAt: null, variants, fulfillment: 'DIGITAL', eventAt: FUTURE }).eventEnded).toBe(false);
    expect(catalogFlags({ firstVisibleAt: null, variants, fulfillment: 'PICKUP' }).eventEnded).toBe(false);
  });
});

describe('Payment methods and order actions of digital orders (BR-STO-001.14, .17)', () => {
  const parent = { userId: 'u', role: 'PARENT' };
  const teacher = { userId: 't', role: 'TEACHER' };

  it('never offers pay at pickup with a digital line', () => {
    expect(paymentMethodsFor(parent, false, false, true)).toEqual([]);
    expect(paymentMethodsFor(teacher, false, false, true)).toEqual([]);
    expect(paymentMethodsFor(teacher, true, false, true)).toEqual(['CARD']);
    expect(paymentMethodsFor(parent, true, true, true)).toEqual(['FAMILY_ACCOUNT', 'CARD']);
    expect(paymentMethodsFor(teacher, false, false, false)).toEqual(['COUNTER']);
  });

  const base = { paymentStatus: 'PAID' as const, paymentMethod: 'CARD' as const, deliveryMethod: 'DIGITAL' as const };
  const now = new Date();

  it('a delivered digital order has no undo or forward step, and the buyer can never cancel it', () => {
    const order = { ...base, status: 'DELIVERED' as const, deliveredAt: now, eventAt: FUTURE };
    expect(orderActions(order, now, 'America/Panama')).toEqual({ forward: null, undo: null, cancel: true });
    expect(() => resolveTransition(order, 'READY', { now, timezone: 'America/Panama', userId: 'u' })).toThrow(ConflictException);
    expect(() => resolveBuyerCancel(order, { now, userId: 'u' })).toThrow(ConflictException);
  });

  it('S20: a manager can cancel a delivered ticket order only while its event is to come', () => {
    const delivered = { ...base, status: 'DELIVERED' as const, deliveredAt: now };
    expect(orderActions({ ...delivered, eventAt: FUTURE }, now, null).cancel).toBe(true);
    expect(orderActions({ ...delivered, eventAt: PAST }, now, null).cancel).toBe(false);
    expect(orderActions(delivered, now, null).cancel).toBe(false);
    expect(orderActions({ ...delivered, status: 'CANCELLED' as const, eventAt: FUTURE }, now, null).cancel).toBe(false);
    const ctx = { now, timezone: null, userId: 'u', reason: 'La familia no asistirá' };
    const patch = resolveTransition({ ...delivered, eventAt: FUTURE }, 'CANCELLED', ctx).patch;
    expect(patch).toMatchObject({ status: 'CANCELLED', cancelReason: 'La familia no asistirá', paymentStatus: 'REFUNDED' });
    expect(() => resolveTransition({ ...delivered, eventAt: FUTURE }, 'CANCELLED', { ...ctx, reason: ' x ' })).toThrow(BadRequestException);
    expect(() => resolveTransition({ ...delivered, eventAt: PAST }, 'CANCELLED', ctx)).toThrow(new ConflictException(apiError('store.eventPassed')));
  });

  it('S20: a delivered physical order still cannot be cancelled', () => {
    const order = { paymentStatus: 'PAID' as const, paymentMethod: 'CARD' as const, deliveryMethod: 'PICKUP' as const, status: 'DELIVERED' as const, deliveredAt: now, eventAt: FUTURE };
    expect(orderActions(order, now, null).cancel).toBe(false);
    expect(() => resolveTransition(order, 'CANCELLED', { now, timezone: null, userId: 'u', reason: 'Prueba' })).toThrow(
      new ConflictException(apiError('store.transitionDenied')),
    );
  });

  it('S20: the event of a ticket order is the earliest of its ticket lines', () => {
    const early = new Date(FUTURE.getTime() - 1000);
    expect(ticketEventAt([{ product: { fulfillment: 'DIGITAL', eventAt: FUTURE } }, { product: { fulfillment: 'DIGITAL', eventAt: early } }])).toBe(early);
    expect(ticketEventAt([{ product: { fulfillment: 'PICKUP', eventAt: null } }, {}])).toBeNull();
  });

  it('an unpaid digital order can still be cancelled while Nuevo, and is never moved by hand', () => {
    const order = { ...base, paymentStatus: 'PENDING' as const, status: 'PENDING' as const, deliveredAt: null };
    expect(orderActions(order, now, null)).toEqual({ forward: null, undo: null, cancel: true });
    expect(resolveBuyerCancel(order, { now, userId: 'u' }).patch.status).toBe('CANCELLED');
    expect(() => resolveTransition(order, 'PROCESSING', { now, timezone: null, userId: 'u' })).toThrow(ConflictException);
  });
});

// --- The service over an in-memory stand-in ---

const parentUser = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };
const teacherUser = { userId: 'u-teacher', organizationId: 'org-1', role: 'TEACHER', permissions: ['VIEW_STORE'] };
const adminUser = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };

function world(settingsOver: Row = {}) {
  const settings: Row = {
    status: 'OPEN',
    reopensAt: null,
    cardEnabled: true,
    chargeToAccountEnabled: true,
    pickupEnabled: true,
    classroomDeliveryEnabled: false,
    pickupLocation: null,
    pickupHours: null,
    ...settingsOver,
  };
  const school = { id: 'SCH-A', organizationId: 'org-1', currentYear: 2026, timezone: 'America/Panama', storeSettings: settings };
  const students: Row[] = [
    { id: 'S-ANA', firstName: 'Ana', fatherName: 'P', schoolId: 'SCH-A', enrollmentStatus: 'ACTIVE', classGroupId: 'G1', classGroup: { name: '7°A' }, parents: ['u-parent', 'u-teacher'] },
    { id: 'S-BETO', firstName: 'Beto', fatherName: 'P', schoolId: 'SCH-A', enrollmentStatus: 'ACTIVE', classGroupId: 'G1', classGroup: { name: '7°A' }, parents: ['u-parent'] },
  ];
  const stock: Record<string, number> = { POLO: 10, TICKET: 8 };
  const physical = { id: 'P1', schoolId: 'SCH-A', name: 'Polo', price: 10, active: true, category: null, fulfillment: 'PICKUP', eventAt: null };
  const digital: Row = { id: 'P2', schoolId: 'SCH-A', name: 'Entrada E2E', price: 5, active: true, category: null, fulfillment: 'DIGITAL', eventAt: FUTURE };
  const variants: Row = {
    POLO: { id: 'POLO', productId: 'P1', label: 'M', get stock() { return stock.POLO; }, product: physical },
    TICKET: { id: 'TICKET', productId: 'P2', label: 'Única', get stock() { return stock.TICKET; }, product: digital },
  };
  const carts: Row[] = [];
  const orders: Row[] = [];
  const tickets: Row[] = [];
  let seq = 0;
  const shape = (o: Row) => ({
    ...o,
    items: o.items.map((i: Row) => ({ ...i, product: variants[i.variantId].product, variant: variants[i.variantId], tickets: tickets.filter((t) => t.orderItemId === i.id).map(({ id, code, voidedAt }) => ({ id, code, voidedAt: voidedAt ?? null })) })),
    user: null,
    student: o.studentId ? { id: o.studentId, firstName: students.find((s) => s.id === o.studentId)?.firstName } : null,
    deliveredBy: null,
    cancelledBy: null,
    school: { timezone: 'America/Panama', currencyCode: 'USD', storeSettings: null },
    charge: null,
  });
  const prisma: any = {
    school: {
      count: jest.fn(async () => 1),
      findFirst: jest.fn(async () => ({ storeSettings: settings })),
      findFirstOrThrow: jest.fn(async () => school),
    },
    storeManager: { count: jest.fn(async () => 0) },
    student: {
      findMany: jest.fn(async ({ where }: any) =>
        students.filter((s) => s.enrollmentStatus === where.enrollmentStatus && s.parents.includes(where.parents.some.userId)),
      ),
    },
    parent: { count: jest.fn(async () => 1) },
    storeCartItem: {
      findMany: jest.fn(async ({ where }: any) => carts.filter((c) => c.userId === where.userId).map((c) => ({ ...c, variant: variants[c.variantId] }))),
      deleteMany: jest.fn(async ({ where }: any) => {
        for (let i = carts.length - 1; i >= 0; i--) if (carts[i].userId === where.userId) carts.splice(i, 1);
      }),
    },
    storeProductVariant: {
      findFirst: jest.fn(async ({ where }: any) => variants[where.id] ?? null),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (data.stock.increment) {
          stock[where.id] += data.stock.increment;
          return { count: 1 };
        }
        if (stock[where.id] < where.stock.gte) return { count: 0 };
        stock[where.id] -= data.stock.decrement;
        return { count: 1 };
      }),
    },
    storeProduct: { findFirst: jest.fn(async () => digital) },
    storeOrder: {
      create: jest.fn(async ({ data }: any) => {
        const id = `O${orders.length + 1}`;
        const row = { id, createdAt: new Date(), paymentStatus: 'PENDING', ...data, items: data.items.create.map((i: Row, k: number) => ({ ...i, id: `${id}-I${k + 1}` })) };
        orders.push(row);
        return shape(row);
      }),
      findUniqueOrThrow: jest.fn(async ({ where }: any) => shape(orders.find((o) => o.id === where.id)!)),
      findFirst: jest.fn(async ({ where }: any) => {
        const o = orders.find((x) => x.id === where.id);
        return o ? shape(o) : null;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const o = orders.find((x) => x.id === where.id && x.status === where.status);
        if (!o) return { count: 0 };
        Object.assign(o, data);
        return { count: 1 };
      }),
      findMany: jest.fn(async ({ where }: any) => orders.filter((o) => where.id.in.includes(o.id)).map((o) => ({ ...o, items: o.items }))),
      update: jest.fn(async ({ where, data }: any) => {
        const o = orders.find((x) => x.id === where.id)!;
        Object.assign(o, data);
        return shape(o);
      }),
    },
    storeTicket: {
      updateMany: jest.fn(async ({ where, data }: any) => {
        const hit = tickets.filter((t) => t.orderItemId.startsWith(`${where.orderItem.orderId}-I`) && !t.voidedAt);
        for (const t of hit) Object.assign(t, data);
        return { count: hit.length };
      }),
      findMany: jest.fn(async ({ where }: any) => tickets.filter((t) => t.schoolId === where.schoolId && where.code.in.includes(t.code)).map((t) => ({ code: t.code }))),
      createMany: jest.fn(async ({ data }: any) => {
        for (const row of data) tickets.push({ id: `T${tickets.length + 1}`, ...row });
      }),
    },
    $executeRaw: jest.fn(async () => 1),
    $queryRaw: jest.fn(async () => [{ orderSequence: ++seq }]),
    $transaction: jest.fn(async (fn: any) => {
      const snapshot = { stock: { ...stock }, orders: orders.map((o) => ({ ...o })), tickets: tickets.map((t) => ({ ...t })), carts: carts.map((c) => ({ ...c })) };
      try {
        return await fn(prisma);
      } catch (e) {
        Object.assign(stock, snapshot.stock);
        orders.splice(0, orders.length, ...snapshot.orders);
        tickets.splice(0, tickets.length, ...snapshot.tickets);
        carts.splice(0, carts.length, ...snapshot.carts);
        throw e;
      }
    }),
  };
  return { prisma, settings, stock, carts, orders, tickets, digital };
}

function setup(user: unknown = parentUser, settingsOver: Row = {}, accounts: Record<string, string> = { 'S-ANA': 'A1', 'S-BETO': 'A1' }) {
  const w = world(settingsOver);
  const finance = { accountsOf: jest.fn(async (_s: string, ids: string[]) => new Map(ids.filter((i) => accounts[i]).map((i) => [i, accounts[i]]))) };
  const push = { sendToUser: jest.fn(async () => undefined) };
  const service = new StoreService(w.prisma as never, { user } as never, push as never, undefined, finance as never);
  return { ...w, service, finance };
}

const line = (variantId: string, quantity: number, studentId: string | null, userId = 'u-parent') => ({ id: `${variantId}-${studentId}`, userId, variantId, quantity, studentId });
const toAna = [{ studentId: 'S-ANA', method: 'PICKUP' }];

describe('Checkout splits physical and digital orders (BR-STO-001.16)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('gives a child one physical and one digital order; the digital one has no delivery choice and no pickup code', async () => {
    const w = setup();
    w.carts.push(line('POLO', 1, 'S-ANA'), line('TICKET', 2, 'S-ANA'));
    const { orders } = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: toAna } as never);
    expect(orders.map((o) => [o.numberLabel, o.deliveryMethod, o.status, o.classGroupName, o.total.toString()])).toEqual([
      ['T-0001', 'PICKUP', 'PENDING', '7°A', '10'],
      ['T-0002', 'DIGITAL', 'PENDING', '7°A', '10'],
    ]);
    expect(orders[1].pickupCode).toBeNull();
    expect(w.tickets).toHaveLength(0);
    expect(w.stock).toEqual({ POLO: 9, TICKET: 6 });
  });

  it('puts children first and the physical order before the digital one; "Para mí" splits too', async () => {
    const w = setup(teacherUser);
    w.carts.push(line('TICKET', 1, null, 'u-teacher'), line('POLO', 1, null, 'u-teacher'), line('TICKET', 1, 'S-ANA', 'u-teacher'));
    // Ana has only a digital line, so only "Para mí" gets a delivery choice.
    const ok = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: [{ method: 'PICKUP' }] } as never);
    expect(ok.orders.map((o) => [o.studentName, o.deliveryMethod])).toEqual([
      ['Ana', 'DIGITAL'],
      [null, 'PICKUP'],
      [null, 'DIGITAL'],
    ]);
  });

  it('a cart of only digital lines needs no delivery at all', async () => {
    const w = setup();
    w.carts.push(line('TICKET', 1, 'S-ANA'));
    const { orders } = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD' } as never);
    expect(orders.map((o) => o.deliveryMethod)).toEqual(['DIGITAL']);
  });

  it('a physical line with `deliveries` omitted still gets the delivery error', async () => {
    const w = setup();
    w.carts.push(line('POLO', 1, 'S-ANA'), line('TICKET', 1, 'S-ANA'));
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD' } as never)).rejects.toThrow(errorText('store.deliveryRequired'));
  });

  it('refuses a delivery entry for a child with only digital lines', async () => {
    const w = setup();
    w.carts.push(line('TICKET', 1, 'S-ANA'));
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: toAna } as never)).rejects.toThrow(BadRequestException);
  });

  it('the family account issues the codes in the checkout, delivers the order and charges it', async () => {
    const w = setup();
    w.carts.push(line('TICKET', 2, 'S-BETO'));
    const { orders } = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'FAMILY_ACCOUNT' } as never);
    expect(orders[0]).toMatchObject({ deliveryMethod: 'DIGITAL', status: 'DELIVERED', paymentStatus: 'PENDING', pickupCode: null });
    expect(orders[0].deliveredAt).toBeInstanceOf(Date);
    expect(orders[0].items[0].tickets).toHaveLength(2);
    expect(orders[0].items[0].tickets.every((t: Row) => /^[A-HJKMNP-Z2-9]{8}$/.test(t.code))).toBe(true);
    expect(createStoreCharge).toHaveBeenCalledTimes(1);
    expect(notifyStoreOrderNew).toHaveBeenCalledWith(expect.anything(), orders[0].id, expect.anything());
    expect(notifyStoreTicketsReady).toHaveBeenCalledWith(expect.anything(), orders[0].id, expect.anything());
  });

  it('a physical order paid on the family account issues no codes and stays Nuevo', async () => {
    const w = setup();
    w.carts.push(line('POLO', 1, 'S-ANA'));
    const { orders } = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'FAMILY_ACCOUNT', deliveries: toAna } as never);
    expect(orders[0].status).toBe('PENDING');
    expect(w.tickets).toHaveLength(0);
    expect(notifyStoreTicketsReady).not.toHaveBeenCalled();
  });

  it('a stock failure issues no codes', async () => {
    const w = setup();
    w.stock.TICKET = 1;
    w.carts.push(line('TICKET', 2, 'S-ANA'));
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'FAMILY_ACCOUNT' } as never)).rejects.toThrow(ConflictException);
    expect(w.tickets).toHaveLength(0);
    expect(w.orders).toHaveLength(0);
  });
});

describe('Payment methods with digital lines (BR-STO-001.14)', () => {
  it('drops pay at pickup from the options and says why checkout is blocked', async () => {
    const w = setup(parentUser, { cardEnabled: false, chargeToAccountEnabled: false });
    w.carts.push(line('TICKET', 1, 'S-ANA'));
    await expect(w.service.checkoutOptions('SCH-A')).resolves.toMatchObject({ methods: [], hasDigital: true });
    for (const paymentMethod of ['COUNTER', 'CARD', undefined]) {
      await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod } as never)).rejects.toThrow(new ConflictException(apiError('store.digitalPayment')));
    }
    expect(w.stock.TICKET).toBe(8);
  });

  it('teachers with card off also get the message, and a physical-only cart keeps pay at pickup', async () => {
    const w = setup(teacherUser, { cardEnabled: false });
    w.carts.push(line('TICKET', 1, null, 'u-teacher'));
    await expect(w.service.checkoutOptions('SCH-A')).resolves.toMatchObject({ methods: [] });
    w.carts.length = 0;
    w.carts.push(line('POLO', 1, null, 'u-teacher'));
    await expect(w.service.checkoutOptions('SCH-A')).resolves.toMatchObject({ methods: ['COUNTER'], hasDigital: false });
  });
});

describe('The event date (BR-STO-001.17)', () => {
  it('refuses to add tickets for a past event, and blocks a line already in the cart at checkout', async () => {
    const w = setup();
    w.digital.eventAt = PAST;
    await expect(w.service.addToCart({ variantId: 'TICKET', quantity: 1, studentId: 'S-ANA' } as never)).rejects.toThrow(new ConflictException(apiError('store.eventPassed')));
    w.carts.push(line('TICKET', 1, 'S-ANA'));
    await expect(w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD' } as never)).rejects.toThrow(new ConflictException(apiError('store.eventPassed')));
    expect(w.stock.TICKET).toBe(8);
  });
});

describe('Paying a digital order by card (BR-STO-001.17, S16)', () => {
  const place = async (w: ReturnType<typeof setup>) => {
    w.carts.push(line('TICKET', 2, 'S-ANA'));
    return (await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD' } as never)).orders[0];
  };

  beforeEach(() => jest.clearAllMocks());

  it('a successful payment issues one code per unit, delivers the order and tells the buyer', async () => {
    const w = setup();
    const order = await place(w);
    const { orders } = await w.service.processPayment({ orderIds: [order.id] } as never);
    expect(orders[0]).toMatchObject({ status: 'DELIVERED', paymentStatus: 'PAID', pickupCode: null });
    expect(orders[0].items[0].tickets).toHaveLength(2);
    expect(notifyStoreTicketsReady).toHaveBeenCalledWith(expect.anything(), order.id, expect.anything());
  });

  it('a failed payment leaves it Nuevo with no codes, payable again', async () => {
    const w = setup();
    const order = await place(w);
    const failed = await w.service.processPayment({ orderIds: [order.id], simulateSuccess: false } as never);
    expect(failed.orders[0]).toMatchObject({ status: 'PENDING', paymentStatus: 'FAILED' });
    expect(w.tickets).toHaveLength(0);
    expect(notifyStoreTicketsReady).not.toHaveBeenCalled();
    const again = await w.service.processPayment({ orderIds: [order.id] } as never);
    expect(again.orders[0]).toMatchObject({ status: 'DELIVERED', paymentStatus: 'PAID' });
    expect(w.tickets).toHaveLength(2);
  });

  it('a paid order cannot be paid again, so codes are never issued twice', async () => {
    const w = setup();
    const order = await place(w);
    await w.service.processPayment({ orderIds: [order.id] } as never);
    await expect(w.service.processPayment({ orderIds: [order.id] } as never)).rejects.toThrow(ConflictException);
    expect(w.tickets).toHaveLength(2);
  });

  it('a physical order paid by card becomes CONFIRMED with no codes', async () => {
    const w = setup();
    w.carts.push(line('POLO', 1, 'S-ANA'));
    const order = (await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: toAna } as never)).orders[0];
    const { orders } = await w.service.processPayment({ orderIds: [order.id] } as never);
    expect(orders[0]).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect(w.tickets).toHaveLength(0);
  });
});

describe('The product editor rules (FR-STO-001.13)', () => {
  function editor(existing: Row | null = null, orderLines = 0) {
    const created: Row[] = [];
    const prisma: any = {
      school: { count: jest.fn(async () => 1) },
      storeManager: { count: jest.fn(async () => 0) },
      storeCategory: { findFirst: jest.fn(async () => ({})) },
      storeProduct: {
        create: jest.fn(async ({ data }: any) => {
          created.push(data);
          return { ...data, imageUrl: null, variants: [] };
        }),
        findFirst: jest.fn(async () => existing),
        update: jest.fn(async ({ data }: any) => ({ ...existing, ...data, imageUrl: null })),
      },
      storeOrderItem: { count: jest.fn(async () => orderLines) },
      storeProductVariant: { findMany: jest.fn(async () => []), updateMany: jest.fn(async () => ({ count: 1 })) },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };
    return { created, prisma, service: new StoreService(prisma as never, { user: adminUser } as never) };
  }
  const input = { schoolId: 'SCH-A', name: 'Entrada E2E', price: 5, variants: [{ label: 'Única', stock: 10 }] };

  it('creates a digital product with its date and a single Única size', async () => {
    const w = editor();
    await w.service.createProduct({ ...input, fulfillment: 'DIGITAL', eventAt: FUTURE.toISOString() } as never);
    expect(w.created[0]).toMatchObject({ fulfillment: 'DIGITAL', eventAt: FUTURE });
  });

  it('refuses a digital product without a date or with other sizes (400)', async () => {
    const w = editor();
    await expect(w.service.createProduct({ ...input, fulfillment: 'DIGITAL' } as never)).rejects.toThrow(new BadRequestException(DIGITAL_EVENT_REQUIRED));
    await expect(
      w.service.createProduct({ ...input, fulfillment: 'DIGITAL', eventAt: FUTURE.toISOString(), variants: [{ label: 'M', stock: 1 }] } as never),
    ).rejects.toThrow(new BadRequestException(DIGITAL_ONLY_UNICA));
    expect(w.created).toHaveLength(0);
  });

  it('a physical product keeps no date', async () => {
    const w = editor();
    await w.service.createProduct({ ...input, eventAt: FUTURE.toISOString(), variants: [{ label: 'M', stock: 1 }] } as never);
    expect(w.created[0]).toMatchObject({ fulfillment: 'PICKUP', eventAt: null });
  });

  const stored = (over: Row = {}) => ({ id: 'P1', schoolId: 'SCH-A', price: 5, active: true, firstVisibleAt: new Date(), fulfillment: 'PICKUP', eventAt: null, variants: [{ id: 'V1', label: 'Única' }], ...over });

  it('changing the type of a product with orders is refused (409), with none it works', async () => {
    const locked = editor(stored(), 3);
    await expect(locked.service.updateProduct({ id: 'P1', fulfillment: 'DIGITAL', eventAt: FUTURE.toISOString() } as never)).rejects.toThrow(
      new ConflictException(DIGITAL_TYPE_LOCKED),
    );
    const free = editor(stored(), 0);
    await free.service.updateProduct({ id: 'P1', fulfillment: 'DIGITAL', eventAt: FUTURE.toISOString() } as never);
    expect(free.prisma.storeProduct.update.mock.calls[0][0].data).toMatchObject({ fulfillment: 'DIGITAL', eventAt: FUTURE });
  });

  it('keeps the date and type when an edit does not send them, and a product with orders can still change its date', async () => {
    const w = editor(stored({ fulfillment: 'DIGITAL', eventAt: FUTURE }), 5);
    await w.service.updateProduct({ id: 'P1', name: 'Entrada' } as never);
    expect(w.prisma.storeProduct.update.mock.calls[0][0].data).toMatchObject({ fulfillment: 'DIGITAL', eventAt: FUTURE });
    const later = new Date(FUTURE.getTime() + 3600_000);
    await w.service.updateProduct({ id: 'P1', eventAt: later.toISOString() } as never);
    expect(w.prisma.storeProduct.update.mock.calls[1][0].data).toMatchObject({ eventAt: later });
  });

  it('a digital product cannot lose its date or gain sizes', async () => {
    const w = editor(stored({ fulfillment: 'DIGITAL', eventAt: FUTURE }), 0);
    await expect(w.service.updateProduct({ id: 'P1', eventAt: null } as never)).rejects.toThrow(new BadRequestException(DIGITAL_EVENT_REQUIRED));
    await expect(w.service.updateProduct({ id: 'P1', variants: [{ id: 'V1', label: 'Única' }, { label: 'M', stock: 1 }] } as never)).rejects.toThrow(
      new BadRequestException(DIGITAL_ONLY_UNICA),
    );
  });
});

describe('Cancelling a ticket order (BR-STO-001.10, .17; S20)', () => {
  const cancel = (w: ReturnType<typeof setup>, orderId: string, reason = 'La familia no asistirá') =>
    new StoreService(w.prisma as never, { user: adminUser } as never, { sendToUser: jest.fn() } as never, undefined, undefined as never).updateOrderStatus({
      orderId,
      status: 'CANCELLED',
      reason,
    } as never);

  const paidByCard = async (w: ReturnType<typeof setup>) => {
    w.carts.push(line('TICKET', 2, 'S-ANA'));
    const order = (await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD' } as never)).orders[0];
    await w.service.processPayment({ orderIds: [order.id] } as never);
    return order;
  };
  const onAccount = async (w: ReturnType<typeof setup>) => {
    w.carts.push(line('TICKET', 2, 'S-BETO'));
    return (await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'FAMILY_ACCOUNT' } as never)).orders[0];
  };

  beforeEach(() => jest.clearAllMocks());

  it('card: Cancelado and Reembolsado, every code voided (none deleted), the seats back on sale, the voided notice only', async () => {
    const w = setup();
    const order = await paidByCard(w);
    expect(w.stock.TICKET).toBe(6);
    const result: Row = await cancel(w, order.id);
    expect(result).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED', cancelReason: 'La familia no asistirá' });
    expect(w.tickets).toHaveLength(2);
    expect(w.tickets.every((t) => t.voidedAt instanceof Date)).toBe(true);
    expect(result.items[0].tickets.map((t: Row) => t.voidedAt)).toEqual([expect.any(Date), expect.any(Date)]);
    expect(w.stock.TICKET).toBe(8);
    expect(cancelChargeOfOrder).not.toHaveBeenCalled();
    expect(notifyStoreTicketsVoided).toHaveBeenCalledWith(expect.anything(), order.id, expect.objectContaining({ credited: 0 }));
    expect(notifyStoreOrderCancelled).not.toHaveBeenCalled();
  });

  it('family account, charge unpaid: the charge is cancelled with the order, which stays PENDING', async () => {
    const w = setup();
    const order = await onAccount(w);
    const result: Row = await cancel(w, order.id, 'Cambio de planes');
    expect(cancelChargeOfOrder).toHaveBeenCalledWith(expect.anything(), order.id, 'Cambio de planes', 'u-admin', { refundPaid: true });
    expect(result).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PENDING' });
    expect(w.tickets.every((t) => t.voidedAt)).toBe(true);
    expect(notifyStoreTicketsVoided).toHaveBeenCalledWith(expect.anything(), order.id, expect.objectContaining({ credited: 0 }));
  });

  it('family account, charge paid: what was paid becomes saldo a favor and the order is Reembolsado', async () => {
    const w = setup();
    const order = await onAccount(w);
    (cancelChargeOfOrder as jest.Mock).mockResolvedValueOnce({ credited: 10 });
    const result: Row = await cancel(w, order.id);
    expect(result).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED' });
    expect(notifyStoreTicketsVoided).toHaveBeenCalledWith(expect.anything(), order.id, expect.objectContaining({ credited: 10 }));
  });

  it('after the event it is 409 "El evento ya pasó." and nothing changes', async () => {
    const w = setup();
    const order = await paidByCard(w);
    w.digital.eventAt = PAST;
    await expect(cancel(w, order.id)).rejects.toThrow(new ConflictException(apiError('store.eventPassed')));
    expect(w.orders[0].status).toBe('DELIVERED');
    expect(w.tickets.some((t) => t.voidedAt)).toBe(false);
    expect(w.stock.TICKET).toBe(6);
    expect(notifyStoreTicketsVoided).not.toHaveBeenCalled();
  });

  it('needs a reason (400)', async () => {
    const w = setup();
    const order = await paidByCard(w);
    await expect(cancel(w, order.id, ' ')).rejects.toThrow(BadRequestException);
    expect(w.orders[0].status).toBe('DELIVERED');
  });

  it('is one transaction: a failing charge cancel leaves the order, the codes and the stock as they were', async () => {
    const w = setup();
    const order = await onAccount(w);
    (cancelChargeOfOrder as jest.Mock).mockRejectedValueOnce(new ConflictException('boom'));
    await expect(cancel(w, order.id)).rejects.toThrow('boom');
    expect(w.orders[0].status).toBe('DELIVERED');
    expect(w.tickets.some((t) => t.voidedAt)).toBe(false);
    expect(w.stock.TICKET).toBe(6);
    expect(notifyStoreTicketsVoided).not.toHaveBeenCalled();
  });

  it('an unpaid ticket order cancelled while Nuevo has no codes, so it gets the generic notice', async () => {
    const w = setup();
    w.carts.push(line('TICKET', 1, 'S-ANA'));
    const order = (await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD' } as never)).orders[0];
    await cancel(w, order.id);
    expect(notifyStoreTicketsVoided).not.toHaveBeenCalled();
    expect(notifyStoreOrderCancelled).toHaveBeenCalled();
  });

  it('the manager panel gets cancel only before the event; the buyer sees no actions', async () => {
    const w = setup();
    const order = await paidByCard(w);
    const admin = new StoreService(w.prisma as never, { user: adminUser } as never);
    await expect(admin.storeOrder(order.id)).resolves.toMatchObject({ actions: { cancel: true } });
    w.digital.eventAt = PAST;
    await expect(admin.storeOrder(order.id)).resolves.toMatchObject({ actions: { cancel: false } });
    await expect(w.service.storeOrder(order.id)).resolves.toMatchObject({ actions: null });
  });

  it('a teacher or the buyer (not managers) get 403, and a missing order 404', async () => {
    const w = setup();
    const order = await paidByCard(w);
    const otherSchoolManager = { userId: 'u-mgr', organizationId: 'org-1', role: 'TEACHER', permissions: ['OPERATE_STORE'] };
    for (const user of [teacherUser, parentUser, otherSchoolManager]) {
      const service = new StoreService(w.prisma as never, { user } as never);
      await expect(service.updateOrderStatus({ orderId: order.id, status: 'CANCELLED', reason: 'Prueba' } as never)).rejects.toThrow(errorText('store.notManager'));
    }
    await expect(cancel(w, 'nope')).rejects.toThrow(errorText('store.orderNotFound'));
    expect(w.orders[0].status).toBe('DELIVERED');
  });
});

describe('Notices (FR-STO-001.11, .22)', () => {
  const actual = jest.requireActual('../notifications/store-notifications');
  const tickets = (voided: boolean) => [{ code: 'ABCD2345' }, { code: 'WXYZ6789' }].map((t) => ({ ...t, voidedAt: voided ? new Date() : null }));
  function mockDb(over: Row = {}) {
    const created: Row[] = [];
    const db: any = {
      storeOrder: {
        findUnique: jest.fn(async () => ({
          id: 'O1',
          number: 1,
          total: 10,
          paymentMethod: 'CARD',
          paymentStatus: 'REFUNDED',
          cancelReason: 'La familia no asistirá',
          items: [{ product: { name: 'Entrada E2E', eventAt: FUTURE }, tickets: tickets(false) }],
          user: { id: 'u-parent', email: 'a@x.test', name: 'Ángela', firstName: 'Ángela', lastName: 'P' },
          school: { name: 'Colegio', slug: 'a', organizationId: 'org-1', organization: { defaultLanguage: 'es' }, timezone: 'America/Panama', currencyCode: 'USD', storeSettings: { name: 'Tienda A' } },
          ...over,
        })),
      },
      notification: { create: jest.fn(async ({ data }: any) => created.push(data)) },
    };
    return { db, created, push: { sendToUser: jest.fn(async () => undefined) }, email: jest.fn(async () => undefined) };
  }

  it('tells the buyer in-app, by push and by email "Tus entradas de ..." with the codes', async () => {
    const m = mockDb();
    await actual.notifyStoreTicketsReady(m.db, 'O1', m.push, m.email);
    expect(m.created).toEqual([
      expect.objectContaining({ recipientId: 'u-parent', type: 'STORE_TICKETS_READY', message: 'Tus entradas de Entrada E2E están listas.', relatedId: 'O1', link: expect.stringContaining('/store/a/orders/O1') }),
    ]);
    expect(m.push.sendToUser).toHaveBeenCalledWith('u-parent', expect.objectContaining({ body: 'Tus entradas de Entrada E2E están listas.' }));
    expect(m.email).toHaveBeenCalledWith(expect.objectContaining({ to: 'a@x.test', subject: 'Tus entradas de Entrada E2E' }));
    const html = (m.email.mock.calls[0] as unknown as [{ html: string }])[0].html;
    expect(html).toContain('ABCD2345');
    expect(html).toContain('WXYZ6789');
  });

  it('a failing email never undoes the in-app notice', async () => {
    const m = mockDb();
    m.email.mockRejectedValueOnce(new Error('smtp down'));
    await expect(actual.notifyStoreTicketsReady(m.db, 'O1', m.push, m.email)).resolves.toBe(true);
    expect(m.created).toHaveLength(1);
  });

  it('the voided notice (card): in-app, push and email with the reason, the codes void, and the card refund line', async () => {
    const m = mockDb({ items: [{ product: { name: 'Entrada E2E', eventAt: FUTURE }, tickets: tickets(true) }] });
    await actual.notifyStoreTicketsVoided(m.db, 'O1', { push: m.push, email: m.email });
    expect(m.created).toEqual([
      expect.objectContaining({
        type: 'STORE_TICKETS_VOIDED',
        title: 'Entradas anuladas · Pedido T-0001',
        message: expect.stringContaining('Estos códigos ya no son válidos. Devolvemos $10.00 a la tarjeta.'),
      }),
    ]);
    expect(m.created[0].message).toContain('La familia no asistirá');
    expect(m.created[0].message).not.toContain('inventario');
    expect(m.push.sendToUser).toHaveBeenCalledTimes(1);
    expect(m.email).toHaveBeenCalledWith(expect.objectContaining({ to: 'a@x.test', subject: 'Entradas anuladas · Pedido T-0001' }));
  });

  it('the refund line by method', () => {
    const { refundText } = jest.requireActual('@/shared/notification-texts');
    const ticketRefundLine = (...args: Parameters<typeof actual.ticketRefund>) => refundText(actual.ticketRefund(...args), 'es');
    expect(ticketRefundLine('CARD', 'REFUNDED', 10, 0, 'USD')).toBe('Devolvemos $10.00 a la tarjeta.');
    expect(ticketRefundLine('FAMILY_ACCOUNT', 'PENDING', 10, 0, 'USD')).toBe('Quitamos el cargo de la cuenta familiar.');
    expect(ticketRefundLine('FAMILY_ACCOUNT', 'REFUNDED', 10, 7.5, 'USD')).toBe('$7.50 quedan como saldo a favor en la cuenta familiar.');
  });
});
