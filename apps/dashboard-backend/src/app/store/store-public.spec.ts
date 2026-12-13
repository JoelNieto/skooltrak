jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../schools/schools.service', () => ({ SchoolsService: class {} }));

import { StorePublicService } from './store-public.service';

/**
 * STO-001-S05 BR .11 on the public catalog: a product of a hidden category is left out of the list and
 * not found by id; an uncategorized active product is still listed.
 */

type Row = Record<string, any>;

function world() {
  const categories: Row[] = [
    { id: 'C-U', schoolId: 'SCH-A', name: 'Uniformes', active: false },
    { id: 'C-OK', schoolId: 'SCH-A', name: 'Libros', active: true },
  ];
  const products: Row[] = [
    { id: 'P-POLO', schoolId: 'SCH-A', categoryId: 'C-U', name: 'Polo E2E', active: true, variants: [] },
    { id: 'P-BOOK', schoolId: 'SCH-A', categoryId: 'C-OK', name: 'Libro', active: true, variants: [] },
    { id: 'P-FREE', schoolId: 'SCH-A', categoryId: null, name: 'Gorra', active: true, variants: [] },
    { id: 'P-OFF', schoolId: 'SCH-A', categoryId: null, name: 'Bufanda', active: false, variants: [] },
  ];
  // Just enough of Prisma's where to run the visible rule.
  const matches = (p: Row, where: Row): boolean =>
    Object.entries(where).every(([key, value]) => {
      if (key === 'OR') return (value as Row[]).some((w) => matches(p, w));
      if (key === 'AND') return (value as Row[]).every((w) => matches(p, w));
      if (key === 'category') {
        const c = categories.find((x) => x.id === p.categoryId);
        return !!c && c.active === (value as Row).is.active;
      }
      if (key === 'variants') return false; // no sizes in this world
      if (key === 'name' || key === 'description') return p[key]?.toLowerCase().includes(value.contains.toLowerCase());
      return p[key] === value;
    });
  const prisma = {
    school: {
      findFirst: jest.fn(async () => ({ storeSettings: { status: 'OPEN', reopensAt: null } })),
      findUnique: jest.fn(async () => ({ storeSettings: { status: 'OPEN', reopensAt: null } })),
    },
    storeCategory: { findMany: jest.fn(async ({ where }: any) => categories.filter((c) => matches(c, where))) },
    storeProduct: {
      findMany: jest.fn(async ({ where }: any) => products.filter((p) => matches(p, where))),
      findFirst: jest.fn(async ({ where }: any) => products.find((p) => matches(p, where)) ?? null),
    },
  };
  return prisma;
}

function setup() {
  const prisma = world();
  const service = new StorePublicService(prisma as never, {} as never, { user: { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] } } as never);
  return { service, prisma };
}

describe('Public catalog hides what a buyer cannot buy (BR-STO-001.11)', () => {
  it('leaves out a product of a hidden category and an inactive one, keeps an uncategorized active one', async () => {
    const { service } = setup();
    const names = (await service.publicStoreProducts('SCH-A')).map((p: Row) => p.name).sort();
    expect(names).toEqual(['Gorra', 'Libro']);
  });

  it('keeps the visible rule when searching', async () => {
    const { service } = setup();
    expect(await service.publicStoreProducts('SCH-A', 'polo')).toEqual([]);
    expect((await service.publicStoreProducts('SCH-A', 'gorra')).map((p: Row) => p.id)).toEqual(['P-FREE']);
  });

  it('does not find a product of a hidden category by id, nor an inactive one', async () => {
    const { service } = setup();
    expect(await service.publicStoreProduct('P-POLO')).toBeNull();
    expect(await service.publicStoreProduct('P-OFF')).toBeNull();
  });

  it('finds an uncategorized active product and one of an active category by id', async () => {
    const { service } = setup();
    expect(await service.publicStoreProduct('P-FREE')).toMatchObject({ id: 'P-FREE' });
    expect(await service.publicStoreProduct('P-BOOK')).toMatchObject({ id: 'P-BOOK' });
  });

  it('lists only active categories', async () => {
    const { service } = setup();
    expect((await service.publicStoreCategories('SCH-A')).map((c: Row) => c.id)).toEqual(['C-OK']);
  });
});
