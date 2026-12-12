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

import { ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '@/auth';
import { SIZE_PRESETS, STORE_TEMPLATE, STORE_TEMPLATE_PRODUCT_COUNT, TEMPLATE_CLOTHING_SIZES } from '@/shared';
import { StoreManageController } from './store-manage.controller';
import { StoreManageService } from './store-manage.service';

jest.mock('../schools/schools.service', () => ({ SchoolsService: class {}, RESERVED_SLUGS: new Set() }));

/**
 * STO-001-S06 FR .14: the uniforms and supplies starter template.
 * docs/product/slices/STO-001-S06-starter-template.md
 */

type Cat = { id: string; schoolId: string; name: string; sortOrder: number; active: boolean };
type Prod = {
  id: string;
  schoolId: string;
  categoryId: string | null;
  name: string;
  price: { toString(): string };
  active: boolean;
  variants: { label: string; stock: number; sortOrder: number }[];
};

function world(seed: { categories?: Cat[]; products?: Partial<Prod>[]; failOnProduct?: number } = {}) {
  let categories: Cat[] = [...(seed.categories ?? [])];
  let products: Prod[] = (seed.products ?? []).map((p, i) => ({
    id: `P${i}`,
    schoolId: 'SCH-1',
    categoryId: null,
    price: 5,
    active: true,
    variants: [],
    name: 'x',
    ...p,
  })) as Prod[];
  let creates = 0;
  const api = () => ({
    storeCategory: {
      findMany: jest.fn(async ({ where }: any) =>
        categories.filter((c) => c.schoolId === where.schoolId).sort((a, b) => a.sortOrder - b.sortOrder),
      ),
      create: jest.fn(async ({ data }: any) => {
        const c = { id: `C${categories.length + 1}`, active: true, ...data };
        categories.push(c);
        return c;
      }),
    },
    storeProduct: {
      findMany: jest.fn(async ({ where }: any) => products.filter((p) => p.schoolId === where.schoolId)),
      create: jest.fn(async ({ data }: any) => {
        if (seed.failOnProduct !== undefined && creates++ === seed.failOnProduct) throw new Error('boom');
        products.push({ id: `N${products.length}`, ...data, variants: data.variants.create });
        return data;
      }),
    },
  });
  const prisma = {
    school: {
      count: jest.fn(
        async ({ where }: any) => (where.id === 'SCH-1' && where.organizationId === 'org-1' ? 1 : 0),
      ),
    },
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      const saved = { categories: [...categories], products: [...products] };
      try {
        return await fn(api());
      } catch (e) {
        categories = saved.categories;
        products = saved.products;
        throw e;
      }
    }),
  };
  return { prisma, categories: () => categories, products: () => products };
}

const request = (user: unknown) => ({ user }) as never;
const admin = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };
const otherAdmin = { ...admin, organizationId: 'org-2' };
const operator = { userId: 'u-op', organizationId: 'org-1', role: 'STAFF', permissions: ['OPERATE_STORE'] };
const teacher = { userId: 'u-t', organizationId: 'org-1', role: 'TEACHER', permissions: ['VIEW_STORE'] };
const run = (w: ReturnType<typeof world>, user: unknown = admin) =>
  new StoreManageService(w.prisma as never, {} as never, request(user)).applyTemplate('SCH-1');
const cat = (id: string, name: string, sortOrder: number, active = true): Cat => ({
  id,
  schoolId: 'SCH-1',
  name,
  sortOrder,
  active,
});

describe('Starter template (STO-001-S06)', () => {
  it('creates the 8 products hidden, at price 0, with their sizes and 0 units', async () => {
    const w = world();
    await expect(run(w)).resolves.toEqual({ created: 8, skipped: 0 });
    expect(w.products().map((p) => p.name)).toEqual([
      'Polo de diario',
      'Pantalón',
      'Falda',
      'Suéter',
      'Uniforme de educación física',
      'Agenda escolar',
      'Lonchera',
      'Útiles básicos',
    ]);
    for (const p of w.products()) {
      expect(p.active).toBe(false);
      expect(Number(p.price.toString())).toBe(0);
      expect(p.variants.every((v) => v.stock === 0)).toBe(true);
    }
    expect(w.products()[0].variants.map((v) => v.label)).toEqual(['4', '6', '8', '10', '12', '14', 'S', 'M', 'L', 'XL']);
    expect(w.products()[6].variants.map((v) => v.label)).toEqual(['Única']);
  });

  it('puts new categories after the existing ones, Uniformes before Útiles', async () => {
    const w = world({ categories: [cat('C0', 'Libros', 3)] });
    await run(w);
    expect(w.categories().map((c) => [c.name, c.sortOrder])).toEqual([
      ['Libros', 3],
      ['Uniformes', 4],
      ['Útiles', 5],
    ]);
  });

  it('starts at 0 in a store without categories', async () => {
    const w = world();
    await run(w);
    expect(w.categories().map((c) => c.sortOrder)).toEqual([0, 1]);
  });

  it('reuses a category ignoring case and accents, without touching its order or visibility', async () => {
    const w = world({ categories: [cat('C1', ' utiles ', 7, false), cat('C2', 'UNIFORMES', 2)] });
    await expect(run(w)).resolves.toEqual({ created: 8, skipped: 0 });
    expect(w.categories()).toHaveLength(2);
    expect(w.categories().find((c) => c.id === 'C1')).toMatchObject({ sortOrder: 7, active: false });
    expect(w.products().filter((p) => p.categoryId === 'C1')).toHaveLength(3);
    expect(w.products().filter((p) => p.categoryId === 'C2')).toHaveLength(5);
  });

  it('skips names the store has, in any category and hidden or not, ignoring case, accents and spaces', async () => {
    const w = world({
      products: [{ name: ' polo DE diario ' }, { name: 'pantalon', active: false }, { name: 'LONCHERA', categoryId: 'X' }],
    });
    await expect(run(w)).resolves.toEqual({ created: 5, skipped: 3 });
    expect(w.products().find((p) => p.name === ' polo DE diario ')?.active).toBe(true);
    expect(w.products().filter((p) => p.name.toLowerCase().includes('lonchera'))).toHaveLength(1);
  });

  it('answers {created: 0, skipped: 8} the second time and adds nothing', async () => {
    const w = world();
    await run(w);
    const [products, categories] = [w.products().length, w.categories().length];
    await expect(run(w)).resolves.toEqual({ created: 0, skipped: 8 });
    expect([w.products().length, w.categories().length]).toEqual([products, categories]);
  });

  it('does not create a category whose products all exist', async () => {
    const w = world({ products: STORE_TEMPLATE[1].products.map((p) => ({ name: p.name })) });
    await expect(run(w)).resolves.toEqual({ created: 5, skipped: 3 });
    expect(w.categories().map((c) => c.name)).toEqual(['Uniformes']);
  });

  it('creates nothing when a write fails', async () => {
    const w = world({ failOnProduct: 6 });
    await expect(run(w)).rejects.toThrow('boom');
    expect(w.products()).toHaveLength(0);
    expect(w.categories()).toHaveLength(0);
  });

  it('is admin-only: 403 for an OPERATE_STORE manager and a teacher, 404 for another organization', async () => {
    await expect(run(world(), operator)).rejects.toThrow(
      new ForbiddenException('Solo la administración puede usar la plantilla.'),
    );
    await expect(run(world(), teacher)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(run(world(), otherAdmin)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('the route is refused to a teacher and a guardian, and let through for an admin and an OPERATE_STORE manager', () => {
    const allowed = (user: unknown): boolean => {
      const context = {
        getType: () => 'http',
        getHandler: () => StoreManageController.prototype.applyTemplate,
        getClass: () => StoreManageController,
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
      } as unknown as ExecutionContext;
      try {
        return new PermissionsGuard(new Reflector()).canActivate(context);
      } catch (e) {
        if (e instanceof ForbiddenException) return false;
        throw e;
      }
    };
    expect(allowed(teacher)).toBe(false);
    expect(allowed({ ...teacher, role: 'PARENT' })).toBe(false);
    expect(allowed(admin)).toBe(true);
    expect(allowed(operator)).toBe(true);
  });

  it('shares its size lists with the editor presets', () => {
    expect(TEMPLATE_CLOTHING_SIZES).toEqual(['4', '6', '8', '10', '12', '14', 'S', 'M', 'L', 'XL']);
    expect(SIZE_PRESETS.find((p) => p.id === 'uniforme')?.sizes).toEqual(['4', '6', '8', '10', '12', '14', '16']);
    expect(SIZE_PRESETS.find((p) => p.id === 'unica')?.sizes).toEqual(['Única']);
    expect(STORE_TEMPLATE_PRODUCT_COUNT).toBe(8);
  });
});
