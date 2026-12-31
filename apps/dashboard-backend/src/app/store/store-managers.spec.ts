// The `@/auth` barrel pulls in better-auth's ESM build, which this Jest setup can't parse; serve the
// guards, decorators and Perm enum from source (as store-activation.spec does).
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../schools/schools.service', () => ({ SchoolsService: class {}, RESERVED_SLUGS: new Set(['manage']) }));

import { errorText } from '@/auth/errors';
import { BadRequestException, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '@/auth';
import { notifyStoreOrderNew } from '../notifications/store-notifications';
import { StoreManageController } from './store-manage.controller';
import { StoreManageService } from './store-manage.service';
import { StoreManagersService } from './store-managers.service';
import { StorePublicService } from './store-public.service';
import { StoreController } from './store.controller';
import { StoreService } from './store.service';
import { assertCanOperate, assertStoreAvailable } from './store-access';

/**
 * STO-001-S03: store managers per school, the back-office access check, the sidebar badge and the new-order
 * notification. docs/product/slices/STO-001-S03-store-managers.md
 */

type Status = 'DRAFT' | 'OPEN' | 'PAUSED' | 'OFF';

function world() {
  const schools = [
    { id: 'SCH-A', organizationId: 'org-1', slug: 'a', name: 'Colegio A', shortName: 'A', timezone: 'America/Panama' },
    { id: 'SCH-B', organizationId: 'org-1', slug: 'b', name: 'Colegio B', shortName: 'B', timezone: 'America/Panama' },
    { id: 'SCH-X', organizationId: 'org-2', slug: 'x', name: 'Otro', shortName: 'X', timezone: 'America/Panama' },
  ];
  const statuses: Record<string, Status> = { 'SCH-A': 'OPEN', 'SCH-B': 'DRAFT', 'SCH-X': 'OPEN' };
  const settings: Record<string, { notifyManagers: boolean }> = {
    'SCH-A': { notifyManagers: true },
    'SCH-B': { notifyManagers: true },
  };
  const users = [
    { id: 'u-staff', organizationId: 'org-1', banned: false, role: { name: 'STAFF' }, name: 'Sofía Secretaría' },
    { id: 'u-teacher', organizationId: 'org-1', banned: false, role: { name: 'TEACHER' }, name: 'Tomás Docente' },
    { id: 'u-banned', organizationId: 'org-1', banned: true, role: { name: 'STAFF' }, name: 'Baneado' },
    { id: 'u-parent', organizationId: 'org-1', banned: false, role: { name: 'PARENT' }, name: 'Padre' },
    { id: 'u-student', organizationId: 'org-1', banned: false, role: { name: 'STUDENT' }, name: 'Alumno' },
    { id: 'u-admin', organizationId: 'org-1', banned: false, role: { name: 'ORG_ADMIN' }, name: 'Admin' },
    { id: 'u-other', organizationId: 'org-2', banned: false, role: { name: 'STAFF' }, name: 'De otra org' },
  ].map((u) => ({ ...u, firstName: null, lastName: null, email: `${u.id}@x.test` }));
  const managers: { schoolId: string; userId: string; createdAt: number }[] = [];
  const orders = [
    { id: 'O1', schoolId: 'SCH-A', status: 'PENDING' },
    { id: 'O2', schoolId: 'SCH-A', status: 'CONFIRMED' },
    { id: 'O3', schoolId: 'SCH-A', status: 'READY' },
    { id: 'O4', schoolId: 'SCH-B', status: 'PENDING' },
    { id: 'O5', schoolId: 'SCH-X', status: 'PENDING' },
  ].map((o, i) => ({
    ...o,
    number: i + 1,
    pickupCode: '1234',
    userId: 'u-parent',
    paymentStatus: 'PENDING',
    paymentMethod: 'CARD',
    deliveredAt: null,
    items: [],
    school: { timezone: 'America/Panama' },
  }));
  const products = [
    { id: 'P-A', schoolId: 'SCH-A' },
    { id: 'P-B', schoolId: 'SCH-B' },
  ];
  const categories = [
    { id: 'C-A', schoolId: 'SCH-A' },
    { id: 'C-B', schoolId: 'SCH-B' },
  ];

  const schoolMatches = (where: any = {}) =>
    schools.filter((s) => {
      if (where.id && where.id !== s.id) return false;
      if (where.organizationId && where.organizationId !== s.organizationId) return false;
      const some = where.storeManagers?.some;
      if (some && !managers.some((m) => m.schoolId === s.id && m.userId === some.userId)) return false;
      return true;
    });
  const userMatches = (where: any = {}) =>
    users.filter((u) => {
      if (where.id && where.id !== u.id) return false;
      if (where.organizationId && where.organizationId !== u.organizationId) return false;
      if (where.banned !== undefined && where.banned !== u.banned) return false;
      if (where.role?.name?.in && !where.role.name.in.includes(u.role.name)) return false;
      if (
        where.storeManagerOf?.none &&
        managers.some((m) => m.userId === u.id && m.schoolId === where.storeManagerOf.none.schoolId)
      )
        return false;
      return true;
    });

  const prisma: any = {
    school: {
      count: jest.fn(async ({ where }: any) => schoolMatches(where).length),
      findFirst: jest.fn(async ({ where }: any): Promise<any> => {
        const s = schoolMatches(where)[0];
        if (!s) return null;
        const storeSettings = statuses[s.id]
          ? {
              status: statuses[s.id],
              name: 'Tienda',
              description: null,
              pickupEnabled: true,
              pickupLocation: null,
              pickupHours: null,
              cardEnabled: true,
              notifyManagers: settings[s.id]?.notifyManagers ?? true,
              pauseMessage: null,
              reopensAt: null,
              openedAt: null,
            }
          : null;
        return { ...s, storeSettings };
      }),
      findMany: jest.fn(async ({ where }: any) =>
        schoolMatches(where).map((s) => ({
          ...s,
          logo: null,
          storeSettings: { status: statuses[s.id], reopensAt: null },
          storeManagers: managers
            .filter((m) => m.schoolId === s.id)
            .map((m) => ({
              user: { name: users.find((u) => u.id === m.userId)!.name, firstName: null, lastName: null },
            })),
        })),
      ),
    },
    parent: { count: jest.fn(async () => 0), findMany: jest.fn(async () => []) },
    storeReopenSubscription: { count: jest.fn(async () => 0), findMany: jest.fn(async () => []) },
    storeManager: {
      count: jest.fn(
        async ({ where }: any) =>
          managers.filter((m) => m.schoolId === where.schoolId && m.userId === where.userId).length,
      ),
      findMany: jest.fn(async ({ where }: any) =>
        managers
          .filter((m) => m.schoolId === where.schoolId)
          .map((m) => ({ user: users.find((u) => u.id === m.userId) })),
      ),
      upsert: jest.fn(async ({ where, create }: any) => {
        const { schoolId, userId } = where.schoolId_userId;
        if (!managers.some((m) => m.schoolId === schoolId && m.userId === userId))
          managers.push({ ...create, createdAt: Date.now() });
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        for (let i = managers.length - 1; i >= 0; i--) {
          if (managers[i].schoolId === where.schoolId && managers[i].userId === where.userId) managers.splice(i, 1);
        }
      }),
    },
    user: {
      count: jest.fn(async ({ where }: any) => userMatches(where).length),
      findMany: jest.fn(async ({ where }: any) => userMatches(where)),
    },
    storeOrder: {
      count: jest.fn(async ({ where }: any) => {
        const inScope = new Set(schoolMatches(where.school).map((s) => s.id));
        return orders.filter((o) => inScope.has(o.schoolId) && where.status.in.includes(o.status)).length;
      }),
      groupBy: jest.fn(async () => []),
      findFirst: jest.fn(async ({ where }: any) => {
        const o = orders.find((x) => x.id === where.id);
        return o && schools.find((s) => s.id === o.schoolId)?.organizationId === where.school.organizationId ? o : null;
      }),
      findMany: jest.fn(async () => []),
      update: jest.fn(async ({ data }: any) => data),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
    storeProduct: {
      count: jest.fn(async () => 1),
      findFirst: jest.fn(async ({ where }: any) => {
        const p = products.find((x) => x.id === where.id);
        return p && schools.find((s) => s.id === p.schoolId)?.organizationId === where.school.organizationId
          ? { ...p, variants: [] }
          : null;
      }),
      findMany: jest.fn(async () => []),
      update: jest.fn(async () => ({})),
      delete: jest.fn(async () => ({})),
    },
    storeOrderItem: { count: jest.fn(async () => 0) },
    storeCategory: {
      findFirst: jest.fn(async ({ where }: any) => {
        const c = categories.find((x) => x.id === where.id);
        return c && schools.find((s) => s.id === c.schoolId)?.organizationId === where.school.organizationId ? c : null;
      }),
      findMany: jest.fn(async () => []),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
      delete: jest.fn(async () => ({})),
    },
    storeSettings: {
      update: jest.fn(async ({ data }: any) => ({ status: 'OPEN', name: 'T', ...data })),
      upsert: jest.fn(),
    },
  };
  return { prisma, managers, statuses, settings };
}

const logos = { getLogoUrl: jest.fn(async () => null) };
const request = (user: unknown) => ({ user }) as never;
const admin = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };
const otherAdmin = { userId: 'u-admin2', organizationId: 'org-2', role: 'ORG_ADMIN', permissions: [] as string[] };
const sofia = {
  userId: 'u-staff',
  organizationId: 'org-1',
  role: 'STAFF',
  permissions: ['VIEW_STORE', 'OPERATE_STORE'],
};
const teacher = {
  userId: 'u-teacher',
  organizationId: 'org-1',
  role: 'TEACHER',
  permissions: ['VIEW_STORE', 'OPERATE_STORE'],
};
const parent = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };

function setup(user: unknown) {
  const w = world();
  return {
    ...w,
    manage: new StoreManageService(w.prisma as never, logos as never, request(user)),
    managersService: new StoreManagersService(w.prisma as never, request(user)),
    shop: new StoreService(w.prisma as never, request(user)),
  };
}

describe('assertCanOperate (BR-STO-001.8)', () => {
  it('lets an admin through without a row, and a manager only for their school', async () => {
    const w = world();
    w.managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    await expect(assertCanOperate(w.prisma as never, admin, 'SCH-B')).resolves.toBeUndefined();
    await expect(assertCanOperate(w.prisma as never, sofia, 'SCH-A')).resolves.toBeUndefined();
    await expect(assertCanOperate(w.prisma as never, sofia, 'SCH-B')).rejects.toThrow(
      errorText('store.notManager'),
    );
  });

  it('refuses OPERATE_STORE without a row, a manager row without the permission, and another organization', async () => {
    const w = world();
    w.managers.push({ schoolId: 'SCH-A', userId: 'u-parent', createdAt: 1 });
    await expect(assertCanOperate(w.prisma as never, teacher, 'SCH-A')).rejects.toThrow(ForbiddenException);
    await expect(assertCanOperate(w.prisma as never, parent, 'SCH-A')).rejects.toThrow(ForbiddenException);
    await expect(assertCanOperate(w.prisma as never, otherAdmin, 'SCH-A')).rejects.toThrow(ForbiddenException);
    await expect(assertCanOperate(w.prisma as never, admin, 'SCH-X')).rejects.toThrow(ForbiddenException);
  });
});

describe('A manager of school A on school B (BR-STO-001.8)', () => {
  const denied = errorText('store.notManager');

  it('gets 403 on settings, link check, status and managers', async () => {
    const { manage, managersService, managers } = setup(sofia);
    managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    await expect(manage.getSettings('SCH-B')).rejects.toThrow(denied);
    await expect(manage.updateSettings('SCH-B', { name: 'X' })).rejects.toThrow(denied);
    await expect(manage.slugAvailability('SCH-B', 'libre')).rejects.toThrow(denied);
    await expect(manage.changeStatus('SCH-B', { status: 'OPEN' } as never)).rejects.toThrow(denied);
    await expect(managersService.list('SCH-B')).rejects.toThrow(denied);
  });

  it('gets 403 on products, categories and orders, including those resolved by id', async () => {
    const { shop, managers } = setup(sofia);
    managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    await expect(shop.storeProductsAdmin('SCH-B')).rejects.toThrow(denied);
    await expect(shop.storeCategoriesAdmin('SCH-B')).rejects.toThrow(denied);
    await expect(shop.storeOrdersAdmin('SCH-B')).rejects.toThrow(denied);
    await expect(shop.createCategory({ schoolId: 'SCH-B', name: 'N' } as never)).rejects.toThrow(denied);
    await expect(shop.createProduct({ schoolId: 'SCH-B', name: 'N', price: 1, variants: [] } as never)).rejects.toThrow(
      denied,
    );
    await expect(shop.updateProduct({ id: 'P-B', name: 'N' } as never)).rejects.toThrow(denied);
    await expect(shop.deleteProduct('P-B')).rejects.toThrow(denied);
    await expect(shop.updateCategory({ id: 'C-B', name: 'N' } as never)).rejects.toThrow(denied);
    await expect(shop.deleteCategory('C-B')).rejects.toThrow(denied);
    await expect(shop.updateOrderStatus({ orderId: 'O4', status: 'PROCESSING' } as never)).rejects.toThrow(denied);
  });

  it('works on school A', async () => {
    const { shop, manage, managers } = setup(sofia);
    managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    await expect(shop.storeProductsAdmin('SCH-A')).resolves.toEqual([]);
    await expect(shop.deleteProduct('P-A')).resolves.toBe(true);
    await expect(shop.updateOrderStatus({ orderId: 'O1', status: 'PROCESSING' } as never)).resolves.toBeDefined();
    await expect(manage.getSettings('SCH-A')).resolves.toMatchObject({ schoolId: 'SCH-A' });
  });

  it('a teacher who manages no store is refused everywhere, and an admin of another organization too', async () => {
    const t = setup(teacher);
    await expect(t.shop.storeOrdersAdmin('SCH-A')).rejects.toThrow(ForbiddenException);
    await expect(t.manage.getSettings('SCH-A')).rejects.toThrow(ForbiddenException);
    await expect(t.manage.setEnabled('SCH-A', false)).rejects.toThrow(ForbiddenException);
    const o = setup(otherAdmin);
    await expect(o.shop.storeProductsAdmin('SCH-A')).rejects.toThrow(ForbiddenException);
    await expect(o.managersService.add('SCH-A', 'u-staff')).rejects.toThrow(ForbiddenException);
  });
});

describe('Manager powers (BR-STO-001.1)', () => {
  it('a manager gets 403 on enabled, with the administration message', async () => {
    const { manage, managers } = setup(sofia);
    managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    await expect(manage.setEnabled('SCH-A', false)).rejects.toThrow(
      'Solo la administración puede encender o apagar la tienda.',
    );
  });

  it('a manager opens, pauses and resumes', async () => {
    const { manage, managers, prisma, statuses } = setup(sofia);
    managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    managers.push({ schoolId: 'SCH-B', userId: 'u-staff', createdAt: 1 });
    // pause an OPEN store
    await expect(
      manage.changeStatus('SCH-A', { status: 'PAUSED', pauseMessage: 'Vuelvo pronto' } as never),
    ).resolves.toMatchObject({
      status: 'PAUSED',
    });
    // resume
    statuses['SCH-A'] = 'PAUSED';
    await expect(manage.changeStatus('SCH-A', { status: 'OPEN' } as never)).resolves.toMatchObject({ status: 'OPEN' });
    // open a draft needs its link, a product, ... (BR .5): the transition itself is allowed, the 409 is S02's
    await expect(manage.changeStatus('SCH-B', { status: 'PAUSED', pauseMessage: 'x' } as never)).rejects.toThrow(
      errorText('store.transitionDenied'),
    );
  });

  it('the settings view carries notifyManagers and a manager can switch it', async () => {
    const { manage, managers, prisma } = setup(sofia);
    managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    const saved = await manage.updateSettings('SCH-A', { notifyManagers: false });
    expect(prisma.storeSettings.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ notifyManagers: false }) }),
    );
    expect(saved.notifyManagers).toBe(false);
    await expect(manage.getSettings('SCH-A')).resolves.toMatchObject({ notifyManagers: true });
  });
});

describe('Managers list (FR-STO-001.8, BR-STO-001.8)', () => {
  it('only staff and teachers of the organization, not banned, are offered', async () => {
    const { managersService } = setup(admin);
    const candidates = await managersService.candidates('SCH-A');
    expect(candidates.map((c) => c.userId).sort()).toEqual(['u-staff', 'u-teacher']);
    expect(candidates[0].email).toBeTruthy();
  });

  it.each(['u-parent', 'u-student', 'u-admin', 'u-other', 'u-banned', 'nobody'])(
    'adding %s answers 400',
    async (id) => {
      const { managersService } = setup(admin);
      await expect(managersService.add('SCH-A', id)).rejects.toThrow(BadRequestException);
      await expect(managersService.add('SCH-A', id)).rejects.toThrow('Solo personal o docentes pueden ser encargados.');
    },
  );

  it('adds a manager, twice changes nothing, and she leaves the candidates', async () => {
    const { managersService, managers } = setup(admin);
    const first = await managersService.add('SCH-A', 'u-staff');
    const second = await managersService.add('SCH-A', 'u-staff');
    expect(first.map((m) => m.userId)).toEqual(['u-staff']);
    expect(second).toEqual(first);
    expect(managers).toHaveLength(1);
    expect((await managersService.candidates('SCH-A')).map((c) => c.userId)).toEqual(['u-teacher']);
  });

  it('removing a manager takes her access away at once', async () => {
    const { managersService, managers } = setup(admin);
    await managersService.add('SCH-A', 'u-staff');
    await expect(managersService.remove('SCH-A', 'u-staff')).resolves.toEqual([]);
    expect(managers).toHaveLength(0);
  });

  it('managers read the list without emails, and cannot add, remove or list candidates', async () => {
    const { managersService, managers } = setup(sofia);
    managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    const list = await managersService.list('SCH-A');
    expect(list).toEqual([{ userId: 'u-staff', name: 'Sofía Secretaría', email: null, role: 'STAFF' }]);
    const msg = 'Solo la administración puede cambiar los encargados.';
    await expect(managersService.add('SCH-A', 'u-teacher')).rejects.toThrow(msg);
    await expect(managersService.remove('SCH-A', 'u-staff')).rejects.toThrow(msg);
    await expect(managersService.candidates('SCH-A')).rejects.toThrow(msg);
  });
});

describe('Tiendas for managers', () => {
  it('admins see every school with its managers, managers only theirs', async () => {
    const a = setup(admin);
    a.managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    const all = await a.manage.listSchools();
    expect(all.map((r) => r.schoolId)).toEqual(['SCH-A', 'SCH-B']);
    expect(all.find((r) => r.schoolId === 'SCH-A')?.managers).toEqual(['Sofía Secretaría']);
    expect(all.find((r) => r.schoolId === 'SCH-B')?.managers).toEqual([]);

    const m = setup(sofia);
    m.managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    expect((await m.manage.listSchools()).map((r) => r.schoolId)).toEqual(['SCH-A']);
  });
});

describe('Sidebar badge (BR-STO-001.18)', () => {
  it('counts only PENDING and CONFIRMED orders of the schools the caller manages', async () => {
    const m = setup(sofia);
    m.managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    await expect(m.managersService.badge()).resolves.toEqual({ schools: 1, newOrders: 2 });
  });

  it('counts every school of the organization for admins, never another organization', async () => {
    await expect(setup(admin).managersService.badge()).resolves.toEqual({ schools: 2, newOrders: 3 });
  });

  it('is empty for a teacher who manages nothing', async () => {
    await expect(setup(teacher).managersService.badge()).resolves.toEqual({ schools: 0, newOrders: 0 });
  });
});

describe('Preview of a draft store', () => {
  it("its managers reach a DRAFT store; other staff don't", async () => {
    const w = world();
    w.managers.push({ schoolId: 'SCH-B', userId: 'u-staff', createdAt: 1 });
    await expect(assertStoreAvailable(w.prisma as never, sofia, 'SCH-B')).resolves.toBe('DRAFT');
    await expect(assertStoreAvailable(w.prisma as never, teacher, 'SCH-B')).rejects.toThrow(errorText('store.unavailable'));
  });

  it('the by-link lookup answers canOperate', async () => {
    const w = world();
    w.managers.push({ schoolId: 'SCH-A', userId: 'u-staff', createdAt: 1 });
    w.prisma.school.findFirst.mockImplementation(
      async (): Promise<any> => ({
        id: 'SCH-A',
        name: 'Colegio A',
        slug: 'a',
        currencyCode: 'USD',
        logo: null,
        storeSettings: {
          status: 'OPEN',
          name: 'T',
          description: null,
          pickupEnabled: true,
          pickupLocation: null,
          pickupHours: null,
        },
      }),
    );
    const lookup = (u: unknown) =>
      new StorePublicService(w.prisma as never, logos as never, request(u)).schoolBySlug('a');
    await expect(lookup(sofia)).resolves.toMatchObject({ canOperate: true });
    await expect(lookup(admin)).resolves.toMatchObject({ canOperate: true });
    await expect(lookup(teacher)).resolves.toMatchObject({ canOperate: false });
    await expect(lookup(parent)).resolves.toMatchObject({ canOperate: false });
  });
});

describe('New-order notification (FR-STO-001.11)', () => {
  function orderDb(opts: { notify: boolean; managers: string[] }) {
    const created: any[] = [];
    const db = {
      storeOrder: {
        findUnique: jest.fn(async () => ({
          id: 'O9',
          number: 9,
          total: 25.5,
          items: [{ quantity: 2 }, { quantity: 1 }],
          school: {
            id: 'SCH-A',
            organizationId: 'org-1',
            currencyCode: 'USD',
            storeSettings: { name: 'Tienda del Colegio E2E', notifyManagers: opts.notify },
            storeManagers: opts.managers.map((userId) => ({ userId })),
          },
        })),
      },
      notification: { create: jest.fn(async ({ data }: any) => created.push(data)) },
    };
    return { db, created };
  }

  it('creates one notification per manager, without the child, and a push', async () => {
    const { db, created } = orderDb({ notify: true, managers: ['u-staff', 'u-teacher'] });
    const push = { sendToUser: jest.fn(async () => undefined) };
    await expect(notifyStoreOrderNew(db as never, 'O9', push as never)).resolves.toBe(2);
    expect(created).toHaveLength(2);
    expect(created[0]).toMatchObject({
      recipientId: 'u-staff',
      type: 'STORE_ORDER_NEW',
      title: 'Pedido nuevo en Tienda del Colegio E2E',
      message: 'T-0009 · 3 artículos · $25.50',
      relatedId: 'O9',
      organizationId: 'org-1',
    });
    expect(push.sendToUser).toHaveBeenCalledTimes(2);
  });

  it('creates none when the setting is off or the store has no managers', async () => {
    const off = orderDb({ notify: false, managers: ['u-staff'] });
    await expect(notifyStoreOrderNew(off.db as never, 'O9')).resolves.toBe(0);
    expect(off.created).toHaveLength(0);
    const none = orderDb({ notify: true, managers: [] });
    await expect(notifyStoreOrderNew(none.db as never, 'O9')).resolves.toBe(0);
    expect(none.created).toHaveLength(0);
  });

  it("a failing notification doesn't fail the checkout", async () => {
    const created = { id: 'O9', items: [], pickupCode: '1234', status: 'PENDING', deliveryMethod: 'PICKUP' };
    const prisma = {
      school: { findFirst: jest.fn(async () => ({ storeSettings: { status: 'OPEN', reopensAt: null } })) },
      student: { findMany: jest.fn(async () => [{ id: 'S1', firstName: 'Ana', fatherName: 'P', classGroupId: null, classGroup: null }]) },
      storeCartItem: {
        findMany: jest.fn(async () => [
          {
            studentId: 'S1',
            variantId: 'V1',
            quantity: 1,
            variant: { productId: 'P', label: 'M', stock: 3, product: { active: true, name: 'Polo', price: 10 } },
          },
        ]),
        deleteMany: jest.fn(),
      },
      storeProductVariant: { updateMany: jest.fn(async () => ({ count: 1 })) },
      $executeRaw: jest.fn(async () => 1),
      $queryRaw: jest.fn(async () => [{ orderSequence: 1 }]),
      storeOrder: {
        create: jest.fn(async () => created),
        findUnique: jest.fn(async () => {
          throw new Error('db down');
        }),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };
    const service = new StoreService(prisma as never, request(parent));
    await expect(service.checkout({ schoolId: 'SCH-A', paymentMethod: 'CARD', deliveries: [{ studentId: 'S1', method: 'PICKUP' }] } as never)).resolves.toMatchObject({ orders: [{ id: 'O9' }] });
    expect(prisma.storeOrder.findUnique).toHaveBeenCalled();
  });
});

describe('Controller permissions', () => {
  const guard = new PermissionsGuard(new Reflector());
  const ctx = (controller: any, handler: string, user: unknown) =>
    ({
      getType: () => 'http',
      getHandler: () => controller.prototype[handler],
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext;

  it.each([
    [StoreManageController, 'schools'],
    [StoreManageController, 'badge'],
    [StoreManageController, 'addManager'],
    [StoreController, 'storeOrdersAdmin'],
    [StoreController, 'classroomList'],
    [StoreController, 'storeProductsAdmin'],
    [StoreController, 'deleteStoreCategory'],
  ])('%p.%s lets OPERATE_STORE and MANAGE_STORE through, and a buyer not', (controller, handler) => {
    expect(guard.canActivate(ctx(controller, handler, sofia))).toBe(true);
    expect(guard.canActivate(ctx(controller, handler, { ...parent, permissions: ['MANAGE_STORE'] }))).toBe(true);
    expect(() => guard.canActivate(ctx(controller, handler, parent))).toThrow(ForbiddenException);
  });
});
