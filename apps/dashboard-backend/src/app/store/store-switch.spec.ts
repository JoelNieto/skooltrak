// The `@/auth` barrel pulls in better-auth's ESM build, which this Jest setup can't parse; serve the
// guards, decorators and Perm enum from source (as academic-setup-access.spec does).
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../schools/schools.service', () => ({ SchoolsService: class {} }));

import { apiError } from '@/auth/errors';
import { ConflictException, ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '@/auth';
import { StoreManageController } from './store-manage.controller';
import { StoreManageService } from './store-manage.service';
import { StorePublicService } from './store-public.service';
import { StoreService } from './store.service';

/**
 * STO-001-S01: a school's store is on or off, and only the right callers see it.
 * docs/product/slices/STO-001-S01-store-switch-per-school.md
 *
 * Runs the real services against an in-memory stand-in for the Prisma lookups they make.
 */

type Status = 'DRAFT' | 'OPEN' | 'PAUSED' | 'OFF';

// Org 1: SCH-OPEN (open store), SCH-OFF (no row), SCH-DRAFT, SCH-PAUSED. Org 2: SCH-OTHER (open store).
function world() {
  const schools = [
    {
      id: 'SCH-OPEN',
      organizationId: 'org-1',
      slug: 'abierta',
      name: 'Abierta',
      shortName: 'AB',
      logo: '',
      status: 'OPEN' as Status | null,
    },
    {
      id: 'SCH-OFF',
      organizationId: 'org-1',
      slug: 'apagada',
      name: 'Apagada',
      shortName: 'AP',
      logo: '',
      status: null as Status | null,
    },
    {
      id: 'SCH-DRAFT',
      organizationId: 'org-1',
      slug: 'borrador',
      name: 'Borrador',
      shortName: 'BO',
      logo: '',
      status: 'DRAFT' as Status | null,
    },
    {
      id: 'SCH-PAUSED',
      organizationId: 'org-1',
      slug: 'pausa',
      name: 'Pausa',
      shortName: 'PA',
      logo: '',
      status: 'PAUSED' as Status | null,
    },
    {
      id: 'SCH-OTHER',
      organizationId: 'org-2',
      slug: 'otra',
      name: 'Otra',
      shortName: 'OT',
      logo: '',
      status: 'OPEN' as Status | null,
    },
  ];
  const orders = [
    { id: 'O1', schoolId: 'SCH-OPEN', userId: 'u-parent', status: 'PENDING', createdAt: new Date() },
    { id: 'O2', schoolId: 'SCH-OPEN', userId: 'u-parent', status: 'DELIVERED', createdAt: new Date() },
    { id: 'O3', schoolId: 'SCH-OFF', userId: 'u-parent', status: 'READY', createdAt: new Date('2020-01-01') },
  ];
  const products = [
    { id: 'P-OFF', schoolId: 'SCH-OFF', active: true, name: 'Polo', variants: [] },
    { id: 'P-OPEN', schoolId: 'SCH-OPEN', active: true, name: 'Polo', variants: [] },
    { id: 'P-DRAFT', schoolId: 'SCH-DRAFT', active: true, name: 'Polo', variants: [] },
  ];
  const variants = [
    { id: 'V-OFF', stock: 5, label: 'M', productId: 'P-OFF', product: { ...products[0], variants: [] } },
    {
      id: 'V-PAUSED',
      stock: 5,
      label: 'M',
      productId: 'P-PAUSED',
      product: { id: 'P-PAUSED', schoolId: 'SCH-PAUSED', active: true, name: 'Polo', variants: [] },
    },
    { id: 'V-OPEN', stock: 5, label: 'M', productId: 'P-OPEN', product: { ...products[1], variants: [] } },
  ];
  const settings: Record<string, Status> = {};
  for (const s of schools) if (s.status) settings[s.id] = s.status;

  const matchesSchool = (s: (typeof schools)[number], where: Record<string, any> = {}) => {
    if (where.id && where.id !== s.id) return false;
    if (where.organizationId && where.organizationId !== s.organizationId) return false;
    if (where.slug && typeof where.slug === 'string' && where.slug !== s.slug) return false;
    // STO-001-S03: the OR of "visible status" and "draft of a school I manage" (these fixtures have no managers).
    if (where.OR) return where.OR.some((alt: Record<string, any>) => !alt.storeManagers && matchesSchool(s, alt));
    const allowed: Status[] | undefined = where.storeSettings?.is?.status?.in;
    if (allowed && !(settings[s.id] && allowed.includes(settings[s.id]))) return false;
    return true;
  };
  const withSettings = (s: (typeof schools)[number]) => ({
    ...s,
    storeSettings: settings[s.id] ? { status: settings[s.id] } : null,
    storeManagers: [],
  });

  const prisma = {
    school: {
      findFirst: jest.fn(async ({ where }: any) => {
        const s = schools.find((x) => matchesSchool(x, where));
        return s ? withSettings(s) : null;
      }),
      findMany: jest.fn(async ({ where }: any) => schools.filter((x) => matchesSchool(x, where)).map(withSettings)),
      count: jest.fn(async ({ where }: any) => schools.filter((x) => matchesSchool(x, where)).length),
    },
    storeManager: { count: jest.fn(async () => 0) },
    storeReopenSubscription: { count: jest.fn(async () => 0), findMany: jest.fn(async () => []) },
    storeSettings: {
      upsert: jest.fn(async ({ where, create, update }: any) => {
        settings[where.schoolId] = settings[where.schoolId] ? update.status : create.status;
        return { schoolId: where.schoolId, status: settings[where.schoolId] };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        settings[where.schoolId] = data.status;
        return { schoolId: where.schoolId, status: data.status };
      }),
    },
    storeOrder: {
      groupBy: jest.fn(async ({ where }: any) => {
        const counts = new Map<string, number>();
        for (const o of orders) {
          // STO-001-S13: the month is each school's own, so the filter is an OR of (school, month start).
          if (where.OR) {
            const hit = where.OR.some(
              (alt: any) => alt.schoolId === o.schoolId && (!alt.createdAt || o.createdAt >= alt.createdAt.gte),
            );
            if (!hit) continue;
          } else if (!where.schoolId.in.includes(o.schoolId)) continue;
          if (where.status?.not && o.status === where.status.not) continue;
          if (where.status?.in && !where.status.in.includes(o.status)) continue;
          counts.set(o.schoolId, (counts.get(o.schoolId) ?? 0) + 1);
        }
        return [...counts].map(([schoolId, n]) => ({ schoolId, _count: { _all: n } }));
      }),
      findMany: jest.fn(async ({ where }: any) =>
        orders.filter((o) => o.schoolId === where.schoolId && o.userId === where.userId),
      ),
      findFirst: jest.fn(async ({ where }: any) => orders.find((o) => o.id === where.id) ?? null),
    },
    storeCategory: { findMany: jest.fn(async () => [{ id: 'C1' }]) },
    storeProduct: {
      findMany: jest.fn(async ({ where }: any) => products.filter((p) => p.schoolId === where.schoolId)),
      findFirst: jest.fn(async ({ where }: any) => products.find((p) => p.id === where.id) ?? null),
      count: jest.fn(async ({ where }: any) => products.filter((p) => p.schoolId === where.schoolId).length),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    storeProductVariant: {
      findFirst: jest.fn(async ({ where }: any) => variants.find((v) => v.id === where.id) ?? null),
    },
    student: { findMany: jest.fn(async () => [{ id: 'S1', firstName: 'Ana', fatherName: 'P', classGroupId: null, classGroup: null }]) },
    storeCartItem: {
      findMany: jest.fn(async () => []),
      create: jest.fn(async () => ({ id: 'CI1' })),
      update: jest.fn(async () => ({ id: 'CI1' })),
    },
  };
  return { prisma, settings };
}

const logos = { getLogoUrl: jest.fn(async () => null) };
const request = (user: unknown) => ({ user }) as never;

const admin = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };
const otherAdmin = { userId: 'u-admin2', organizationId: 'org-2', role: 'ORG_ADMIN', permissions: [] as string[] };
const parent = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };
const teacher = { userId: 'u-teacher', organizationId: 'org-1', role: 'TEACHER', permissions: ['VIEW_STORE'] };
const staff = { userId: 'u-staff', organizationId: 'org-1', role: 'STAFF', permissions: ['VIEW_STORE'] };

function manage(user: unknown) {
  const w = world();
  return { ...w, service: new StoreManageService(w.prisma as never, logos as never, request(user)) };
}
function shop(user: unknown) {
  const w = world();
  return { ...w, service: new StoreService(w.prisma as never, request(user)) };
}
function directory(user: unknown) {
  const w = world();
  return { ...w, service: new StorePublicService(w.prisma as never, logos as never, request(user)) };
}

describe('Tiendas list (FR-STO-001.1)', () => {
  it('lists every school of the organization, OFF when it has no row, with its order counts', async () => {
    const { service } = manage(admin);
    const rows = await service.listSchools();
    expect(rows.map((r) => [r.schoolId, r.status])).toEqual([
      ['SCH-OPEN', 'OPEN'],
      ['SCH-OFF', 'OFF'],
      ['SCH-DRAFT', 'DRAFT'],
      ['SCH-PAUSED', 'PAUSED'],
    ]);
    const open = rows.find((r) => r.schoolId === 'SCH-OPEN');
    expect(open).toMatchObject({ slug: 'abierta', ordersThisMonth: 2, openOrders: 1 });
    // The old READY order of SCH-OFF is not this month's but is still open.
    expect(rows.find((r) => r.schoolId === 'SCH-OFF')).toMatchObject({ ordersThisMonth: 0, openOrders: 1 });
  });

  it('never lists a school of another organization (cross-tenant)', async () => {
    const { service } = manage(otherAdmin);
    const rows = await service.listSchools();
    expect(rows.map((r) => r.schoolId)).toEqual(['SCH-OTHER']);
  });
});

describe('Switching a store on and off (FR-STO-001.2, BR-STO-001.7)', () => {
  it('switching on a store with no row creates it as DRAFT', async () => {
    const { service, settings } = manage(admin);
    await expect(service.setEnabled('SCH-OFF', true)).resolves.toEqual({ schoolId: 'SCH-OFF', status: 'DRAFT' });
    expect(settings['SCH-OFF']).toBe('DRAFT');
  });

  it('switching on a store that is already on leaves it as it is', async () => {
    const { service, settings } = manage(admin);
    await expect(service.setEnabled('SCH-OPEN', true)).resolves.toEqual({ schoolId: 'SCH-OPEN', status: 'OPEN' });
    expect(settings['SCH-OPEN']).toBe('OPEN');
    await service.setEnabled('SCH-PAUSED', true);
    expect(settings['SCH-PAUSED']).toBe('PAUSED');
  });

  it('switching off keeps products and orders, and switching on again returns DRAFT', async () => {
    const { service, prisma, settings } = manage(admin);
    await expect(service.setEnabled('SCH-OPEN', false)).resolves.toEqual({ schoolId: 'SCH-OPEN', status: 'OFF' });
    expect(settings['SCH-OPEN']).toBe('OFF');
    // Only the settings row is written: no product or order is deleted or changed.
    expect(prisma.storeProduct.delete).not.toHaveBeenCalled();
    expect(prisma.storeProduct.deleteMany).not.toHaveBeenCalled();
    expect(prisma.storeSettings.update).toHaveBeenCalledTimes(1);
    await expect(service.setEnabled('SCH-OPEN', true)).resolves.toEqual({ schoolId: 'SCH-OPEN', status: 'DRAFT' });
  });

  it('refuses a school of another organization with 403 (cross-tenant)', async () => {
    const { service, settings } = manage(otherAdmin);
    await expect(service.setEnabled('SCH-OFF', true)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.setEnabled('SCH-OPEN', false)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.changeStatus('SCH-DRAFT', { status: 'OPEN' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(settings['SCH-OFF']).toBeUndefined();
    expect(settings['SCH-OPEN']).toBe('OPEN');
    expect(settings['SCH-DRAFT']).toBe('DRAFT');
  });
});

describe('Store status changes (BR-STO-001.1)', () => {
  it('opens a DRAFT store', async () => {
    const { service, settings } = manage(admin);
    await expect(service.changeStatus('SCH-DRAFT', { status: 'OPEN' })).resolves.toMatchObject({
      schoolId: 'SCH-DRAFT',
      status: 'OPEN',
    });
    expect(settings['SCH-DRAFT']).toBe('OPEN');
  });

  it.each([
    ['SCH-OFF', 'OPEN'],
    ['SCH-OPEN', 'OPEN'],
    ['SCH-OPEN', 'DRAFT'],
    ['SCH-DRAFT', 'PAUSED'],
    ['SCH-DRAFT', 'OFF'],
    ['SCH-PAUSED', 'PAUSED'],
  ])('%s to %s answers 409 "Cambio de estado no permitido."', async (schoolId, target) => {
    const { service } = manage(admin);
    await expect(service.changeStatus(schoolId, { status: target as Status })).rejects.toThrow(
      new ConflictException(apiError('store.transitionDenied')),
    );
  });
});

describe('Who may use the Tiendas endpoints (FR-STO-001.1)', () => {
  const handlers: (keyof StoreManageController)[] = ['schools', 'setEnabled', 'changeStatus'];

  function allowed(handler: keyof StoreManageController, user: unknown): boolean {
    const context = {
      getType: () => 'http',
      getHandler: () => StoreManageController.prototype[handler],
      getClass: () => StoreManageController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
    try {
      return new PermissionsGuard(new Reflector()).canActivate(context);
    } catch (e) {
      if (e instanceof ForbiddenException) return false;
      throw e;
    }
  }

  it.each(handlers)('%s is refused to a teacher', (h) => expect(allowed(h, teacher)).toBe(false));
  it.each(handlers)('%s is refused to a staff member', (h) => expect(allowed(h, staff)).toBe(false));
  it.each(handlers)('%s is refused to a guardian', (h) => expect(allowed(h, parent)).toBe(false));
  it.each(handlers)('%s is allowed to an admin', (h) => expect(allowed(h, admin)).toBe(true));
  it.each(handlers)('%s is allowed to a holder of MANAGE_STORE', (h) =>
    expect(allowed(h, { ...staff, permissions: ['MANAGE_STORE'] })).toBe(true),
  );
});

describe('Buyer endpoints follow the store status (BR-STO-001.2)', () => {
  const unavailable = new NotFoundException(apiError('store.unavailable'));

  it.each(['SCH-OFF', 'SCH-DRAFT'])('catalog of %s answers 404 to a guardian', async (schoolId) => {
    const { service } = shop(parent);
    await expect(service.storeCategories(schoolId)).rejects.toThrow(unavailable);
    await expect(service.storeProducts(schoolId)).rejects.toThrow(unavailable);
    await expect(service.myCart(schoolId)).rejects.toThrow(unavailable);
    await expect(service.checkout({ schoolId } as never)).rejects.toThrow(unavailable);
  });

  it('a product of an OFF store answers 404, and so does adding it to the cart', async () => {
    const { service } = shop(parent);
    await expect(service.storeProduct('P-OFF')).rejects.toThrow(unavailable);
    await expect(service.addToCart({ variantId: 'V-OFF', quantity: 1 } as never)).rejects.toThrow(unavailable);
  });

  it.each(['SCH-OFF', 'SCH-DRAFT'])('an admin previews %s', async (schoolId) => {
    const { service } = shop(admin);
    await expect(service.storeCategories(schoolId)).resolves.toEqual([{ id: 'C1' }]);
    await expect(service.storeProducts(schoolId)).resolves.toBeDefined();
  });

  it('a holder of MANAGE_STORE previews too', async () => {
    const { service } = shop({ ...staff, permissions: ['MANAGE_STORE'] });
    await expect(service.storeCategories('SCH-OFF')).resolves.toEqual([{ id: 'C1' }]);
  });

  it('an OPEN store works for a guardian', async () => {
    const { service } = shop(parent);
    await expect(service.storeCategories('SCH-OPEN')).resolves.toEqual([{ id: 'C1' }]);
    await expect(service.addToCart({ variantId: 'V-OPEN', quantity: 1, studentId: 'S1' } as never)).resolves.toEqual({ id: 'CI1' });
  });

  it('a PAUSED store can be read, but adding to the cart and checking out answer 409', async () => {
    const { service } = shop(parent);
    await expect(service.storeCategories('SCH-PAUSED')).resolves.toEqual([{ id: 'C1' }]);
    await expect(service.myCart('SCH-PAUSED')).resolves.toEqual([]);
    const paused = new ConflictException(apiError('store.paused'));
    await expect(service.addToCart({ variantId: 'V-PAUSED', quantity: 1 } as never)).rejects.toThrow(paused);
    await expect(service.checkout({ schoolId: 'SCH-PAUSED' } as never)).rejects.toThrow(paused);
  });

  it('refuses the store of another organization with 403 (cross-tenant)', async () => {
    const { service } = shop(parent);
    await expect(service.storeCategories('SCH-OTHER')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('order reads ignore the store status', async () => {
    const { service } = shop(parent);
    await expect(service.myOrders('SCH-OFF')).resolves.toHaveLength(1);
    await expect(service.storeOrder('O3')).resolves.toMatchObject({ id: 'O3' });
  });
});

describe('Store directory and link lookup (BR-STO-001.3)', () => {
  it('a guardian sees the OPEN and PAUSED stores of their organization only', async () => {
    const { service } = directory(parent);
    const rows = await service.publicSchoolsDirectory();
    expect(rows.map((r) => r.slug).sort()).toEqual(['abierta', 'pausa']);
  });

  it("an admin also sees DRAFT stores, never another organization's", async () => {
    const { service } = directory(admin);
    const rows = await service.publicSchoolsDirectory();
    expect(rows.map((r) => r.slug).sort()).toEqual(['abierta', 'borrador', 'pausa']);
  });

  it('looks up an open store by link', async () => {
    const { service } = directory(parent);
    await expect(service.schoolBySlug('abierta')).resolves.toMatchObject({ id: 'SCH-OPEN', slug: 'abierta' });
  });

  it.each(['apagada', 'borrador', 'otra', 'no-existe'])('the link "%s" answers 404 to a guardian', async (slug) => {
    const { service } = directory(parent);
    await expect(service.schoolBySlug(slug)).rejects.toThrow(new NotFoundException(apiError('store.unavailable')));
  });

  it("a draft store is found by an admin, but another organization's link is not", async () => {
    const { service } = directory(admin);
    await expect(service.schoolBySlug('borrador')).resolves.toMatchObject({ id: 'SCH-DRAFT' });
    await expect(service.schoolBySlug('otra')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('the public catalog follows the status too', async () => {
    const { service } = directory(parent);
    await expect(service.publicStoreCategories('SCH-OFF')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.publicStoreProduct('P-OFF')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.publicStoreProducts('SCH-OPEN')).resolves.toHaveLength(1);
  });
});
