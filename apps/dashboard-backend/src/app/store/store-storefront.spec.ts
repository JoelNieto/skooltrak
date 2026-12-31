// See store-orders.spec: serve the guards, Perm and the email templates from source.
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
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { notifyStoreReopened } from '../notifications/store-notifications';
import { catalogFlags, sizeRange } from './store-catalog';
import { StoreManageService } from './store-manage.service';
import { StorePublicService } from './store-public.service';
import { StoreReopenService } from './store-reopen.service';
import { StoreService } from './store.service';

/**
 * STO-001-S07: catalog flags, "Avisarme cuando abra" and its notice, students can't buy (BR .12), the card
 * payment guard (BR .19) and useSchoolBranding.
 * docs/product/slices/STO-001-S07-storefront-browse.md
 */

type Row = Record<string, any>;
const NOW = new Date('2026-12-12T15:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const STUDENT_MSG = errorText('store.studentsCantBuy');
const NOT_PAYABLE = errorText('store.orderNotPayable');

const request = (user: unknown) => ({ user }) as never;
const parent = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };
const teacher = { userId: 'u-teacher', organizationId: 'org-1', role: 'TEACHER', permissions: ['VIEW_STORE'] };
const staff = { userId: 'u-staff', organizationId: 'org-1', role: 'STAFF', permissions: ['VIEW_STORE'] };
const student = { userId: 'u-student', organizationId: 'org-1', role: 'STUDENT', permissions: ['VIEW_STORE'] };
const admin = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };

describe('Catalog flags (BR-STO-001.18)', () => {
  const sizes = (...stock: number[]) => stock.map((s, i) => ({ label: ['S', 'M', 'L'][i] ?? `T${i}`, stock: s }));
  const flags = (variants: { label: string; stock: number }[], firstVisibleAt: Date | null = null) =>
    catalogFlags({ firstVisibleAt, variants }, NOW);

  it('soldOut when every size is at 0', () => {
    expect(flags(sizes(0, 0))).toMatchObject({ totalStock: 0, soldOut: true, lowStock: false });
    expect(flags(sizes(0, 1))).toMatchObject({ soldOut: false });
  });

  it('lowStock at 1 and 5 units in total, not at 6, never when sold out', () => {
    expect(flags(sizes(1)).lowStock).toBe(true);
    expect(flags(sizes(2, 3)).lowStock).toBe(true);
    expect(flags(sizes(6)).lowStock).toBe(false);
    expect(flags(sizes(0)).lowStock).toBe(false);
  });

  it('isNew below 14 days after it first became visible, not at 14 and not when never visible', () => {
    expect(flags(sizes(9), new Date(NOW.getTime() - 13 * DAY)).isNew).toBe(true);
    expect(flags(sizes(9), new Date(NOW.getTime() - 14 * DAY)).isNew).toBe(false);
    expect(flags(sizes(9), null).isNew).toBe(false);
  });

  it('sizeRange: one size shows its label, several first–last in order', () => {
    expect(sizeRange([{ label: 'Única' }])).toBe('Única');
    expect(sizeRange([{ label: '4' }, { label: '6' }, { label: 'XL' }])).toBe('4–XL');
    expect(sizeRange([{ label: 'S' }, { label: 'M' }, { label: 'L' }, { label: 'XL' }])).toBe('S–XL');
    expect(sizeRange([])).toBe('');
  });

  it('the public catalog and product carry the flags', async () => {
    const product = { id: 'P1', schoolId: 'SCH-A', name: 'Polo', active: true, imageUrl: null, firstVisibleAt: null, variants: sizes(3) };
    const prisma = {
      school: { findFirst: jest.fn(async () => ({ storeSettings: { status: 'OPEN', reopensAt: null } })) },
      storeProduct: { findMany: jest.fn(async () => [product]), findFirst: jest.fn(async () => product) },
    };
    const service = new StorePublicService(prisma as never, {} as never, request(parent));
    const [listed] = await service.publicStoreProducts('SCH-A');
    expect(listed).toMatchObject({ totalStock: 3, soldOut: false, lowStock: true, isNew: false, sizeRange: 'S' });
    expect(await service.publicStoreProduct('P1')).toMatchObject({ totalStock: 3, lowStock: true, sizeRange: 'S' });
  });
});

describe('By-link lookup (FR-STO-001.15)', () => {
  function lookup(user: unknown, subscribed: boolean) {
    const prisma = {
      school: {
        findFirst: jest.fn(async () => ({
          id: 'SCH-A',
          name: 'Colegio A',
          slug: 'a',
          currencyCode: 'USD',
          logo: null,
          storeSettings: {
            status: 'PAUSED',
            name: 'Tienda A',
            description: null,
            pickupEnabled: true,
            pickupLocation: 'Biblioteca',
            pickupHours: '7:30',
            cardEnabled: true,
            useSchoolBranding: false,
            pauseMessage: 'Inventario',
            reopensAt: new Date(NOW.getTime() + 3 * DAY),
          },
        })),
      },
      storeManager: { count: jest.fn(async () => 0) },
      storeReopenSubscription: { count: jest.fn(async () => (subscribed ? 1 : 0)) },
    };
    return new StorePublicService(prisma as never, {} as never, request(user));
  }

  it('carries reopenSubscribed, cardEnabled, useSchoolBranding and who can buy', async () => {
    const s = await lookup(parent, true).schoolBySlug('a');
    expect(s.store).toMatchObject({ reopenSubscribed: true, cardEnabled: true, useSchoolBranding: false, pickupEnabled: true });
    expect(s.canBuy).toBe(true);
    expect((await lookup(parent, false).schoolBySlug('a')).store.reopenSubscribed).toBe(false);
    expect((await lookup(student, false).schoolBySlug('a')).canBuy).toBe(false);
  });
});

function reopenWorld(status: 'PAUSED' | 'OPEN' | 'DRAFT' = 'PAUSED') {
  const settings: Row = { status, name: 'Tienda A', reopensAt: null, pauseMessage: 'Inventario', useSchoolBranding: true };
  const schools: Row = {
    'SCH-A': { id: 'SCH-A', organizationId: 'org-1', organization: { defaultLanguage: 'es' }, name: 'Colegio A', slug: 'a', timezone: 'America/Panama', storeSettings: settings },
    'SCH-X': { id: 'SCH-X', organizationId: 'org-2', name: 'Otro', slug: 'x', timezone: 'America/Panama', storeSettings: { status: 'PAUSED', reopensAt: null } },
  };
  const users: Row = {
    'u-parent': { id: 'u-parent', email: 'ana@x.test', name: 'Ana Pérez', firstName: 'Ana', lastName: 'Pérez' },
    'u-teacher': { id: 'u-teacher', email: 'tom@x.test', name: 'Tom Díaz', firstName: 'Tom', lastName: 'Díaz' },
  };
  const subs: Row[] = [];
  const notifications: Row[] = [];
  const prisma: any = {
    school: {
      count: jest.fn(async ({ where }: any) => (schools[where.id]?.organizationId === where.organizationId ? 1 : 0)),
      findFirst: jest.fn(async ({ where }: any) => {
        const s = schools[where.id];
        return s && s.organizationId === where.organizationId ? s : null;
      }),
      findUnique: jest.fn(async ({ where }: any) => schools[where.id] ?? null),
    },
    storeManager: { count: jest.fn(async () => 0) },
    storeReopenSubscription: {
      upsert: jest.fn(async ({ create }: any) => {
        if (!subs.some((s) => s.schoolId === create.schoolId && s.userId === create.userId)) {
          subs.push({ id: `S${subs.length + 1}`, ...create });
        }
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        const drop = subs.filter(
          (s) => (!where.id?.in || where.id.in.includes(s.id)) && (!where.schoolId || s.schoolId === where.schoolId) && (!where.userId || s.userId === where.userId),
        );
        for (const d of drop) subs.splice(subs.indexOf(d), 1);
        return { count: drop.length };
      }),
      findMany: jest.fn(async (args: any) => {
        const where = args.where;
        const bySchool = subs.filter((s) => (where?.schoolId ? s.schoolId === where.schoolId : schools[s.schoolId].storeSettings.status === 'OPEN'));
        const rows: Row[] = bySchool.map((s) => ({ ...s, user: users[s.userId] }));
        return args.distinct ? rows.filter((r, i) => rows.findIndex((x) => x.schoolId === r.schoolId) === i) : rows;
      }),
    },
    storeSettings: {
      update: jest.fn(async ({ where, data }: any) => Object.assign(schools[where.schoolId].storeSettings, data)),
      findMany: jest.fn(async ({ where }: any) =>
        Object.values(schools)
          .filter((s: Row) => s.storeSettings.status === where.status && s.storeSettings.reopensAt && s.storeSettings.reopensAt <= where.reopensAt.lte)
          .map((s: Row) => ({ schoolId: s.id })),
      ),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const hit = where.schoolId.in.filter((id: string) => schools[id].storeSettings.status === 'PAUSED');
        for (const id of hit) Object.assign(schools[id].storeSettings, data);
        return { count: hit.length };
      }),
    },
    notification: { create: jest.fn(async ({ data }: any) => notifications.push(data)) },
  };
  return { prisma, subs, notifications, settings };
}

describe('Avisarme cuando abra (BR-STO-001.6)', () => {
  it('subscribes while paused, twice keeps one, unsubscribing works', async () => {
    const w = reopenWorld();
    const service = new StoreService(w.prisma as never, request(parent));
    await expect(service.subscribeReopen('SCH-A')).resolves.toEqual({ subscribed: true });
    await service.subscribeReopen('SCH-A');
    expect(w.subs).toHaveLength(1);
    await expect(service.unsubscribeReopen('SCH-A')).resolves.toEqual({ subscribed: false });
    expect(w.subs).toHaveLength(0);
  });

  it('409 when the store is not paused', async () => {
    const w = reopenWorld('OPEN');
    const service = new StoreService(w.prisma as never, request(parent));
    await expect(service.subscribeReopen('SCH-A')).rejects.toThrow(new ConflictException(apiError('store.notPaused')));
  });

  it('403 for a student, 404 for a school of another organization', async () => {
    const w = reopenWorld();
    await expect(new StoreService(w.prisma as never, request(student)).subscribeReopen('SCH-A')).rejects.toThrow(
      new ForbiddenException(STUDENT_MSG),
    );
    await expect(new StoreService(w.prisma as never, request(student)).unsubscribeReopen('SCH-A')).rejects.toThrow(STUDENT_MSG);
    await expect(new StoreService(w.prisma as never, request(parent)).subscribeReopen('SCH-X')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('guardian, teacher and staff can subscribe', async () => {
    const w = reopenWorld();
    for (const user of [parent, teacher, staff]) {
      await expect(new StoreService(w.prisma as never, request(user)).subscribeReopen('SCH-A')).resolves.toEqual({ subscribed: true });
    }
  });
});

describe('Reopen notice (BR-STO-001.6)', () => {
  const subscribe = (w: ReturnType<typeof reopenWorld>) => {
    w.subs.push({ id: 'S1', schoolId: 'SCH-A', userId: 'u-parent' }, { id: 'S2', schoolId: 'SCH-A', userId: 'u-teacher' });
  };

  it('notifies each subscriber once in-app, by push and by email, and deletes the subscriptions', async () => {
    const w = reopenWorld('OPEN');
    subscribe(w);
    const push = { sendToUser: jest.fn(async () => undefined) };
    const email = jest.fn(async (_m: any) => undefined);
    await expect(notifyStoreReopened(w.prisma as never, 'SCH-A', { push, email })).resolves.toBe(2);
    expect(w.notifications).toHaveLength(2);
    expect(w.notifications[0]).toMatchObject({
      type: 'STORE_REOPENED',
      recipientId: 'u-parent',
      title: 'La tienda Tienda A ya abrió',
      message: 'Ya puedes hacer tu pedido.',
    });
    expect(push.sendToUser).toHaveBeenCalledTimes(2);
    expect(email).toHaveBeenCalledTimes(2);
    expect(email.mock.calls[0][0]).toMatchObject({ to: 'ana@x.test', subject: 'La tienda Tienda A ya abrió' });
    expect(w.subs).toHaveLength(0);
    await expect(notifyStoreReopened(w.prisma as never, 'SCH-A', { push, email })).resolves.toBe(0);
    expect(w.notifications).toHaveLength(2);
  });

  it('a failing push or email never stops the others', async () => {
    const w = reopenWorld('OPEN');
    subscribe(w);
    const push = {
      sendToUser: jest.fn(async () => {
        throw new Error('fcm down');
      }),
    };
    const email = jest.fn(async () => {
      throw new Error('resend down');
    });
    await expect(notifyStoreReopened(w.prisma as never, 'SCH-A', { push, email })).resolves.toBe(2);
    expect(email).toHaveBeenCalledTimes(2);
  });

  it('a failing in-app notification for one subscriber skips only that one', async () => {
    const w = reopenWorld('OPEN');
    subscribe(w);
    w.prisma.notification.create.mockRejectedValueOnce(new Error('db'));
    await expect(notifyStoreReopened(w.prisma as never, 'SCH-A', { email: jest.fn() })).resolves.toBe(1);
    expect(w.notifications).toHaveLength(1);
  });

  it('a manager resuming the store notifies the subscribers, once', async () => {
    const w = reopenWorld('PAUSED');
    subscribe(w);
    const push = { sendToUser: jest.fn(async () => undefined) };
    const manage = new StoreManageService(w.prisma as never, {} as never, request(admin), push as never);
    await manage.changeStatus('SCH-A', { status: 'OPEN' } as never);
    expect(w.settings).toMatchObject({ status: 'OPEN', pauseMessage: null, reopensAt: null });
    expect(w.notifications).toHaveLength(2);
    expect(w.subs).toHaveLength(0);
    // Pause and resume again: nobody is subscribed, nobody is told twice.
    await manage.changeStatus('SCH-A', { status: 'PAUSED', pauseMessage: 'Otra vez' } as never);
    await manage.changeStatus('SCH-A', { status: 'OPEN' } as never);
    expect(w.notifications).toHaveLength(2);
  });

  it('opening a draft store notifies nobody', async () => {
    const w = reopenWorld('DRAFT');
    subscribe(w);
    w.prisma.storeProduct = { count: jest.fn(async () => 1) };
    w.prisma.school.findFirst.mockImplementation(async () => ({ ...w.prisma.school, id: 'SCH-A', slug: 'a', storeSettings: w.settings, timezone: 'UTC' }));
    const manage = new StoreManageService(w.prisma as never, {} as never, request(admin));
    await manage.changeStatus('SCH-A', { status: 'OPEN' } as never);
    expect(w.notifications).toHaveLength(0);
  });

  it('the hourly job reopens only paused stores past their return date, clears the pause and notifies', async () => {
    const w = reopenWorld('PAUSED');
    w.settings.reopensAt = new Date(NOW.getTime() - 1000);
    subscribe(w);
    const job = new StoreReopenService(w.prisma as never);
    await expect(job.runDue(NOW)).resolves.toBe(1);
    expect(w.settings).toMatchObject({ status: 'OPEN', pauseMessage: null, reopensAt: null });
    expect(w.notifications).toHaveLength(2);
    expect(w.subs).toHaveLength(0);
  });

  it('the hourly job leaves a store whose return date has not come, and stores without a date', async () => {
    const w = reopenWorld('PAUSED');
    w.settings.reopensAt = new Date(NOW.getTime() + DAY);
    subscribe(w);
    const job = new StoreReopenService(w.prisma as never);
    await expect(job.runDue(NOW)).resolves.toBe(0);
    expect(w.settings.status).toBe('PAUSED');
    w.settings.reopensAt = null;
    await job.runDue(NOW);
    expect(w.settings.status).toBe('PAUSED');
    expect(w.notifications).toHaveLength(0);
    expect(w.subs).toHaveLength(2);
  });

  it('the hourly job still tells subscribers of a store a write already reopened', async () => {
    const w = reopenWorld('OPEN');
    subscribe(w);
    await expect(new StoreReopenService(w.prisma as never).runDue(NOW)).resolves.toBe(1);
    expect(w.notifications).toHaveLength(2);
  });
});

describe('Students do not buy (BR-STO-001.12)', () => {
  const prisma: any = { school: { count: jest.fn(async () => 1) } };
  const service = (user: unknown) => new StoreService(prisma, request(user));

  it.each([
    ['addToCart', (s: StoreService) => s.addToCart({ variantId: 'V1', quantity: 1 } as never)],
    ['updateCartItem', (s: StoreService) => s.updateCartItem({ cartItemId: 'C1', quantity: 1 } as never)],
    ['checkout', (s: StoreService) => s.checkout({ schoolId: 'SCH-A' } as never)],
    ['processPayment', (s: StoreService) => s.processPayment({ orderIds: ['O1'] } as never)],
    ['subscribeReopen', (s: StoreService) => s.subscribeReopen('SCH-A')],
  ])('%s answers 403 for a student', async (_name, run) => {
    await expect(run(service(student))).rejects.toThrow(new ForbiddenException(STUDENT_MSG));
  });

  it('a guardian, teacher or staff member is not stopped by the guard', async () => {
    for (const user of [parent, teacher, staff]) {
      // Past the guard the service reaches the database: the variant isn't found (404), not 403.
      const s = new StoreService({ storeProductVariant: { findFirst: jest.fn(async () => null) } } as never, request(user));
      await expect(s.addToCart({ variantId: 'V1', quantity: 1 } as never)).rejects.toBeInstanceOf(NotFoundException);
    }
  });
});

describe('Card payment guard (BR-STO-001.19)', () => {
  const order = (over: Row = {}) => ({
    id: 'O1',
    schoolId: 'SCH-A',
    userId: 'u-parent',
    status: 'PENDING',
    paymentStatus: 'PENDING',
    paymentMethod: 'CARD',
    items: [],
    ...over,
  });
  function pay(row: Row, user: unknown = parent) {
    const prisma: any = {
      storeOrder: {
        findMany: jest.fn(async () => [row]),
        update: jest.fn(async ({ data }: any) => ({ ...row, ...data, school: null, user: null })),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
      school: {
        findFirst: jest.fn(async () => ({ storeSettings: { status: 'OPEN', reopensAt: null } })),
      },
    };
    return new StoreService(prisma, request(user))
      .processPayment({ orderIds: ['O1'] } as never)
      .then((r) => r.orders[0]);
  }

  it.each([
    ['a paid order', { paymentStatus: 'PAID' }],
    ['a delivered order', { status: 'DELIVERED' }],
    ['a cancelled order', { status: 'CANCELLED' }],
    ['a non-card order', { paymentMethod: 'COUNTER' }],
    ['a refunded order', { paymentStatus: 'REFUNDED' }],
  ])('refuses %s with 409', async (_name, over) => {
    await expect(pay(order(over))).rejects.toThrow(new ConflictException(NOT_PAYABLE));
  });

  it('another user keeps 403', async () => {
    await expect(pay(order({ userId: 'u-other' }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('pays an unpaid card order, and a failed payment can be retried', async () => {
    await expect(pay(order())).resolves.toMatchObject({ paymentStatus: 'PAID', status: 'CONFIRMED' });
    await expect(pay(order({ paymentStatus: 'FAILED' }))).resolves.toMatchObject({ paymentStatus: 'PAID' });
  });
});

describe('useSchoolBranding (settings)', () => {
  it('reads true by default and writes through updateSettings', async () => {
    const settings: Row = { status: 'OPEN', name: 'Tienda A', reopensAt: null, pickupEnabled: true, cardEnabled: true };
    const school = { id: 'SCH-A', organizationId: 'org-1', name: 'Colegio A', shortName: 'A', slug: 'a', timezone: 'UTC', currencyCode: 'USD', storeSettings: settings };
    const prisma: any = {
      school: { findFirst: jest.fn(async () => school), update: jest.fn(), count: jest.fn(async () => 1) },
      storeProduct: { count: jest.fn(async () => 1) },
      storeSettings: { update: jest.fn(async ({ data }: any) => Object.assign(settings, data)) },
    };
    const manage = new StoreManageService(prisma, {} as never, request(admin));
    expect((await manage.getSettings('SCH-A')).useSchoolBranding).toBe(true);
    const saved = await manage.updateSettings('SCH-A', { useSchoolBranding: false } as never);
    expect(prisma.storeSettings.update.mock.calls[0][0].data).toMatchObject({ useSchoolBranding: false });
    expect(saved.useSchoolBranding).toBe(false);
  });
});
