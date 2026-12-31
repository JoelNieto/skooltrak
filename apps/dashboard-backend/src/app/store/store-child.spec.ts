jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/email/templates'),
  sendEmail: jest.fn(async () => undefined),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../schools/schools.service', () => ({ SchoolsService: class {}, RESERVED_SLUGS: new Set(['manage']) }));

import { apiError, errorText } from '@/auth/errors';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { StoreManageService } from './store-manage.service';
import { StoreService } from './store.service';

/**
 * STO-001-S08: buy for a child (BR .12), cart lines per child, delivery per child (BR .13), one order per child
 * (BR .16), one payment for all of them (BR .19), and the pickup / classroom settings (BR .5).
 * docs/product/slices/STO-001-S08-buy-for-a-child.md
 */

const NOT_YOURS = errorText('store.notYourChild');
type Row = Record<string, any>;
const request = (user: unknown) => ({ user }) as never;
const parent = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };
const teacher = { userId: 'u-teacher', organizationId: 'org-1', role: 'TEACHER', permissions: ['VIEW_STORE'] };
const admin = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };

function world(settingsOver: Row = {}) {
  const settings: Row = {
    status: 'OPEN',
    reopensAt: null,
    cardEnabled: true,
    pickupEnabled: true,
    classroomDeliveryEnabled: true,
    pickupLocation: 'Biblioteca',
    pickupHours: '7:30 a 9:00',
    ...settingsOver,
  };
  const students: Row[] = [
    { id: 'S-ANA', firstName: 'Ana', fatherName: 'P', schoolId: 'SCH-A', enrollmentStatus: 'ACTIVE', classGroupId: 'G1', classGroup: { name: '7°A' }, parents: ['u-parent', 'u-teacher'] },
    { id: 'S-BETO', firstName: 'Beto', fatherName: 'P', schoolId: 'SCH-A', enrollmentStatus: 'ACTIVE', classGroupId: 'G1', classGroup: { name: '7°A' }, parents: ['u-parent'] },
    { id: 'S-NOGROUP', firstName: 'Dani', fatherName: 'P', schoolId: 'SCH-A', enrollmentStatus: 'ACTIVE', classGroupId: null, classGroup: null, parents: ['u-parent'] },
    { id: 'S-OTHER', firstName: 'Eva', fatherName: 'P', schoolId: 'SCH-B', enrollmentStatus: 'ACTIVE', classGroupId: 'G2', classGroup: { name: '8°B' }, parents: ['u-parent'] },
    { id: 'S-GONE', firstName: 'Fer', fatherName: 'P', schoolId: 'SCH-A', enrollmentStatus: 'WITHDRAWN', classGroupId: 'G1', classGroup: { name: '7°A' }, parents: ['u-parent'] },
    { id: 'S-CARLA', firstName: 'Carla', fatherName: 'D', schoolId: 'SCH-A', enrollmentStatus: 'ACTIVE', classGroupId: 'G1', classGroup: { name: '7°A' }, parents: ['u-other'] },
  ];
  const stock: Record<string, number> = { V1: 5, V2: 2 };
  const product = { id: 'P1', schoolId: 'SCH-A', name: 'Polo', price: 10, active: true, category: null, variants: [], firstVisibleAt: null };
  const variants: Row = {
    V1: { id: 'V1', productId: 'P1', label: 'M', get stock() { return stock.V1; }, product },
    V2: { id: 'V2', productId: 'P1', label: 'L', get stock() { return stock.V2; }, product },
  };
  const carts: Row[] = [];
  const orders: Row[] = [];
  let seq = 0;
  let id = 0;
  const line = (c: Row) => ({ ...c, student: c.studentId ? { id: c.studentId, firstName: students.find((s) => s.id === c.studentId)?.firstName } : null, variant: variants[c.variantId] });
  const prisma: any = {
    school: {
      count: jest.fn(async () => 1),
      findFirst: jest.fn(async () => ({ storeSettings: settings })),
    },
    storeManager: { count: jest.fn(async () => 0) },
    student: {
      findMany: jest.fn(async ({ where }: any) =>
        students.filter((s) => s.schoolId === where.schoolId && s.enrollmentStatus === where.enrollmentStatus && s.parents.includes(where.parents.some.userId)),
      ),
    },
    storeProductVariant: {
      findFirst: jest.fn(async ({ where }: any) => variants[where.id] ?? null),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (stock[where.id] < where.stock.gte) return { count: 0 };
        stock[where.id] -= data.stock.decrement;
        return { count: 1 };
      }),
    },
    storeProduct: { findFirst: jest.fn(async () => product) },
    storeCartItem: {
      findMany: jest.fn(async ({ where }: any) =>
        carts.filter((c) => c.userId === where.userId && (!where.variantId || c.variantId === where.variantId)).map(line),
      ),
      findFirst: jest.fn(async ({ where }: any) => {
        const c = carts.find((x) => x.id === where.id && x.userId === where.userId);
        return c ? { ...line(c), variant: { ...variants[c.variantId], product } } : null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `CI${++id}`, studentId: null, ...data };
        // The partial unique indexes: one line per (user, size, child), and per (user, size) without a child.
        if (carts.some((c) => c.userId === row.userId && c.variantId === row.variantId && c.studentId === row.studentId)) {
          throw new Error('unique violation');
        }
        carts.push(row);
        return line(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const c = carts.find((x) => x.id === where.id)!;
        Object.assign(c, data);
        return line(c);
      }),
      delete: jest.fn(async ({ where }: any) => {
        carts.splice(carts.findIndex((c) => c.id === where.id), 1);
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        for (let i = carts.length - 1; i >= 0; i--) if (carts[i].userId === where.userId) carts.splice(i, 1);
      }),
    },
    storeOrder: {
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `O${orders.length + 1}`, status: 'PENDING', paymentStatus: 'PENDING', ...data, items: data.items.create };
        orders.push(row);
        return { ...row, user: null, school: null, student: row.studentId ? { id: row.studentId, firstName: students.find((s) => s.id === row.studentId)?.firstName } : null };
      }),
      findMany: jest.fn(async ({ where }: any) => orders.filter((o) => where.id.in.includes(o.id))),
      update: jest.fn(async ({ where, data }: any) => {
        const o = orders.find((x) => x.id === where.id)!;
        Object.assign(o, data);
        return { ...o, user: null, school: null, student: null };
      }),
      findUnique: jest.fn(async () => null),
    },
    $executeRaw: jest.fn(async () => 1),
    $queryRaw: jest.fn(async () => [{ orderSequence: ++seq }]),
    $transaction: jest.fn(async (fn: any) => {
      // A failure inside the transaction undoes everything it did.
      const snapshot = { stock: { ...stock }, orders: orders.length, carts: carts.map((c) => ({ ...c })) };
      try {
        return await fn(prisma);
      } catch (e) {
        Object.assign(stock, snapshot.stock);
        orders.length = snapshot.orders;
        carts.splice(0, carts.length, ...snapshot.carts);
        throw e;
      }
    }),
  };
  return { prisma, settings, stock, carts, orders, students };
}

function setup(user: unknown = parent, settingsOver: Row = {}) {
  const w = world(settingsOver);
  return { ...w, service: new StoreService(w.prisma as never, request(user)) };
}

const ana = (variantId = 'V1', quantity = 1) => ({ variantId, quantity, studentId: 'S-ANA' }) as never;

describe('Who a guardian can buy for (BR-STO-001.12)', () => {
  it.each([
    ['a child that is not theirs', 'S-CARLA'],
    ['a linked child of another school', 'S-OTHER'],
    ['a withdrawn child', 'S-GONE'],
  ])('refuses %s with 400', async (_n, studentId) => {
    const w = setup();
    await expect(w.service.addToCart({ variantId: 'V1', quantity: 1, studentId } as never)).rejects.toThrow(new BadRequestException(NOT_YOURS));
    expect(w.carts).toHaveLength(0);
  });

  it('a guardian line without a child gets the same 400, and a move to someone else too', async () => {
    const w = setup();
    await expect(w.service.addToCart({ variantId: 'V1', quantity: 1 } as never)).rejects.toThrow(new BadRequestException(NOT_YOURS));
    const line = await w.service.addToCart(ana());
    await expect(w.service.updateCartItem({ cartItemId: line.id, studentId: 'S-CARLA' } as never)).rejects.toThrow(NOT_YOURS);
    await expect(w.service.updateCartItem({ cartItemId: line.id, studentId: null } as never)).rejects.toThrow(NOT_YOURS);
  });

  it('a teacher buys "Para mí", and a child only when linked to them', async () => {
    const w = setup(teacher);
    await expect(w.service.addToCart({ variantId: 'V1', quantity: 1 } as never)).resolves.toMatchObject({ studentId: null });
    await expect(w.service.addToCart(ana('V1', 1))).resolves.toMatchObject({ studentId: 'S-ANA' });
    await expect(w.service.addToCart({ variantId: 'V1', quantity: 1, studentId: 'S-BETO' } as never)).rejects.toThrow(NOT_YOURS);
  });

  it('checkout re-checks the child', async () => {
    const w = setup();
    await w.service.addToCart(ana());
    w.students.find((s) => s.id === 'S-ANA')!.enrollmentStatus = 'WITHDRAWN';
    await expect(
      w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: [{ studentId: 'S-ANA', method: 'PICKUP' }] } as never),
    ).rejects.toThrow(new BadRequestException(NOT_YOURS));
    expect(w.orders).toHaveLength(0);
  });
});

describe('Cart lines per child', () => {
  it('the same size for the same child adds up; for two children it stays two lines', async () => {
    const w = setup();
    await w.service.addToCart(ana());
    await w.service.addToCart(ana());
    await w.service.addToCart({ variantId: 'V1', quantity: 1, studentId: 'S-BETO' } as never);
    expect(w.carts.map((c) => [c.studentId, c.quantity])).toEqual([['S-ANA', 2], ['S-BETO', 1]]);
  });

  it('two lines of one size without a child cannot coexist (the add finds the first)', async () => {
    const w = setup(teacher);
    await w.service.addToCart({ variantId: 'V1', quantity: 1 } as never);
    await w.service.addToCart({ variantId: 'V1', quantity: 2 } as never);
    expect(w.carts).toHaveLength(1);
    expect(w.carts[0].quantity).toBe(3);
  });

  it('stock counts every line of the size, whoever it is for', async () => {
    const w = setup();
    await w.service.addToCart(ana('V1', 3));
    await expect(
      w.service.addToCart({ variantId: 'V1', quantity: 3, studentId: 'S-BETO' } as never),
    ).rejects.toThrow(new ConflictException(apiError('store.stockShort', { item: 'Polo (M)' })));
    await expect(w.service.addToCart({ variantId: 'V1', quantity: 2, studentId: 'S-BETO' } as never)).resolves.toBeDefined();
  });

  it('moving a line merges it into the line of the same size and child, checking the total', async () => {
    const w = setup();
    await w.service.addToCart(ana());
    const beto = await w.service.addToCart({ variantId: 'V1', quantity: 1, studentId: 'S-BETO' } as never);
    await w.service.updateCartItem({ cartItemId: beto.id, studentId: 'S-ANA' } as never);
    expect(w.carts).toHaveLength(1);
    expect(w.carts[0]).toMatchObject({ studentId: 'S-ANA', quantity: 2 });
    // Too much for the stock once merged.
    const w2 = setup();
    await w2.service.addToCart(ana('V2', 2));
    const b = await w2.service.addToCart({ variantId: 'V2', quantity: 1, studentId: 'S-BETO' } as never).catch((e) => e);
    expect(b).toBeInstanceOf(ConflictException);
  });

  it('moving to a child without a line of that size just changes the owner', async () => {
    const w = setup();
    const line = await w.service.addToCart(ana('V1', 2));
    await w.service.updateCartItem({ cartItemId: line.id, studentId: 'S-BETO' } as never);
    expect(w.carts).toEqual([expect.objectContaining({ studentId: 'S-BETO', quantity: 2 })]);
  });
});

describe('Checkout options and delivery per child (BR-STO-001.13)', () => {
  it('lists the buyable children, with classroom first when the child has a group', async () => {
    const w = setup();
    const options = await w.service.checkoutOptions('SCH-A');
    expect(options.children.map((c) => c.firstName)).toEqual(['Ana', 'Beto', 'Dani']);
    expect(options.children[0]).toMatchObject({ classGroupName: '7°A', deliveryMethods: ['CLASSROOM', 'PICKUP'] });
    expect(options.children[2]).toMatchObject({ classGroupName: null, deliveryMethods: ['PICKUP'] });
    expect(options).toMatchObject({ canBuyForMe: false, selfDeliveryMethods: [], pickupLocation: 'Biblioteca' });
  });

  it('classroom needs the switch on', async () => {
    const w = setup(parent, { classroomDeliveryEnabled: false });
    expect((await w.service.checkoutOptions('SCH-A')).children[0].deliveryMethods).toEqual(['PICKUP']);
    await w.service.addToCart(ana());
    await expect(
      w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: [{ studentId: 'S-ANA', method: 'CLASSROOM' }] } as never),
    ).rejects.toThrow(new ConflictException(apiError('store.noDeliveryFor', { name: 'Ana' })));
  });

  it('a child without a group gets pickup only, and nothing when pickup is off too (409)', async () => {
    const w = setup();
    await w.service.addToCart({ variantId: 'V1', quantity: 1, studentId: 'S-NOGROUP' } as never);
    await expect(
      w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: [{ studentId: 'S-NOGROUP', method: 'CLASSROOM' }] } as never),
    ).rejects.toThrow(errorText('store.noDeliveryFor', { name: 'Dani' }));
    w.settings.pickupEnabled = false;
    await expect(
      w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: [{ studentId: 'S-NOGROUP', method: 'PICKUP' }] } as never),
    ).rejects.toThrow(new ConflictException(apiError('store.noDeliveryFor', { name: 'Dani' })));
    expect(w.orders).toHaveLength(0);
  });

  it('"Para mí" is always pickup, and 409 when the store has pickup off', async () => {
    const w = setup(teacher);
    await w.service.addToCart({ variantId: 'V1', quantity: 1 } as never);
    expect(await w.service.checkoutOptions('SCH-A')).toMatchObject({ canBuyForMe: true, selfDeliveryMethods: ['PICKUP'] });
    await expect(
      w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'COUNTER', deliveries: [{ studentId: null, method: 'CLASSROOM' }] } as never),
    ).rejects.toThrow(errorText('store.noDeliveryForMe'));
    w.settings.pickupEnabled = false;
    await expect(
      w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'COUNTER', deliveries: [{ studentId: null, method: 'PICKUP' }] } as never),
    ).rejects.toThrow(new ConflictException(apiError('store.noDeliveryForMe')));
  });
});

describe('One order per child, one payment (BR-STO-001.16, .19)', () => {
  const both = [
    { studentId: 'S-ANA', method: 'CLASSROOM' },
    { studentId: 'S-BETO', method: 'PICKUP' },
  ];

  it('creates one order per child with its own number, code, delivery and the class group snapshot (pickup too), Beto after Ana', async () => {
    const w = setup();
    await w.service.addToCart({ variantId: 'V1', quantity: 1, studentId: 'S-BETO' } as never);
    await w.service.addToCart(ana('V1', 2));
    const { orders } = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', notes: 'Hola', deliveries: both } as never);
    expect(orders.map((o) => [o.number, o.studentName, o.deliveryMethod, o.classGroupName, o.total.toString()])).toEqual([
      [1, 'Ana', 'CLASSROOM', '7°A', '20'],
      [2, 'Beto', 'PICKUP', '7°A', '10'],
    ]);
    expect(w.orders.map((o) => o.pickupCode)).toEqual([expect.stringMatching(/^\d{4}$/), expect.stringMatching(/^\d{4}$/)]);
    expect(w.orders.every((o) => o.notes === 'Hola' && o.paymentMethod === 'CARD')).toBe(true);
    expect(w.stock.V1).toBe(2);
    expect(w.carts).toHaveLength(0);
  });

  it('a teacher gets one order for "Para mí", and the children come first', async () => {
    const w = setup(teacher);
    await w.service.addToCart({ variantId: 'V1', quantity: 1 } as never);
    await w.service.addToCart(ana());
    const { orders } = await w.service.checkout({
      schoolId: 'SCH-A',
      paymentMethod: 'COUNTER',
      deliveries: [{ studentId: null, method: 'PICKUP' }, { studentId: 'S-ANA', method: 'PICKUP' }],
    } as never);
    expect(orders.map((o) => o.studentName)).toEqual(['Ana', null]);
    expect(orders.map((o) => o.forSelf)).toEqual([false, true]);
  });

  it('a stock failure creates nothing and moves no stock', async () => {
    const w = setup();
    await w.service.addToCart(ana('V2', 1));
    await w.service.addToCart({ variantId: 'V1', quantity: 1, studentId: 'S-BETO' } as never);
    w.prisma.storeProductVariant.updateMany.mockImplementationOnce(async () => ({ count: 1 })).mockImplementationOnce(async () => ({ count: 0 }));
    await expect(
      w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: both } as never),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(w.orders).toHaveLength(0);
    expect(w.carts).toHaveLength(2);
  });

  it('refuses a missing, repeated or foreign delivery entry', async () => {
    const w = setup();
    await w.service.addToCart(ana());
    const checkout = (deliveries: unknown) => w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries } as never);
    await expect(checkout([])).rejects.toBeInstanceOf(BadRequestException);
    await expect(checkout([{ studentId: 'S-BETO', method: 'PICKUP' }])).rejects.toBeInstanceOf(BadRequestException);
    await expect(checkout([{ studentId: 'S-ANA', method: 'PICKUP' }, { studentId: 'S-ANA', method: 'PICKUP' }])).rejects.toBeInstanceOf(BadRequestException);
  });

  it('one payment covers every order, or none when any is not payable', async () => {
    const w = setup();
    await w.service.addToCart(ana());
    await w.service.addToCart({ variantId: 'V1', quantity: 1, studentId: 'S-BETO' } as never);
    const { orders } = await w.service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: both } as never);
    const ids = orders.map((o) => o.id);
    w.orders[1].paymentStatus = 'PAID';
    await expect(w.service.processPayment({ orderIds: ids } as never)).rejects.toThrow(errorText('store.orderNotPayable'));
    expect(w.orders[0].paymentStatus).toBe('PENDING');
    w.orders[1].paymentStatus = 'PENDING';
    const paid = await w.service.processPayment({ orderIds: ids } as never);
    expect(paid.orders.map((o) => [o.paymentStatus, o.status])).toEqual([['PAID', 'CONFIRMED'], ['PAID', 'CONFIRMED']]);
    await expect(w.service.processPayment({ orderIds: [...ids, 'nope'] } as never)).rejects.toThrow(errorText('store.orderNotFound'));
  });
});

describe('Pickup and classroom switches, and BR-STO-001.5', () => {
  function manage(over: Row) {
    const settings: Row = { status: 'DRAFT', name: 'T', reopensAt: null, pickupEnabled: true, classroomDeliveryEnabled: false, cardEnabled: true, ...over };
    const school = { id: 'SCH-A', organizationId: 'org-1', name: 'Colegio A', shortName: 'A', slug: 'a', timezone: 'UTC', currencyCode: 'USD', storeSettings: settings };
    const prisma: any = {
      school: { findFirst: jest.fn(async () => school), update: jest.fn(), count: jest.fn(async () => 1) },
      storeProduct: { count: jest.fn(async () => 1) },
      storeSettings: { update: jest.fn(async ({ data }: any) => Object.assign(settings, data)) },
    };
    return { prisma, service: new StoreManageService(prisma, {} as never, request(admin)) };
  }

  it('a draft store with pickup off and classroom on lacks no delivery method; with both off it does', async () => {
    await expect(manage({ pickupEnabled: false, classroomDeliveryEnabled: true }).service.getSettings('SCH-A')).resolves.toMatchObject({ missing: [] });
    await expect(manage({ pickupEnabled: false }).service.getSettings('SCH-A')).resolves.toMatchObject({ missing: ['una forma de entrega'] });
    await expect(manage({}).service.getSettings('SCH-A')).resolves.toMatchObject({ missing: [], classroomDeliveryEnabled: false });
  });

  it('reads and writes both switches', async () => {
    const m = manage({});
    const saved = await m.service.updateSettings('SCH-A', { pickupEnabled: false, classroomDeliveryEnabled: true } as never);
    expect(m.prisma.storeSettings.update.mock.calls[0][0].data).toMatchObject({ pickupEnabled: false, classroomDeliveryEnabled: true });
    expect(saved).toMatchObject({ pickupEnabled: false, classroomDeliveryEnabled: true });
  });
});
