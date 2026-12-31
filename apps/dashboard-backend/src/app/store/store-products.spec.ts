// Same mocks as store-orders.spec: serve the guards and permissions from source, keep better-auth's ESM out of Jest.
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
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { StoreService } from './store.service';

/**
 * STO-001-S05: price before showing (BR .20), `firstVisibleAt` (BR .18), hidden products and categories
 * (BR .11), delete with orders, the admin list and access.
 * docs/product/slices/STO-001-S05-products-table.md
 */

type Row = Record<string, any>;

function world() {
  const schools = [
    { id: 'SCH-A', organizationId: 'org-1' },
    { id: 'SCH-B', organizationId: 'org-2' },
  ];
  const categories: Row[] = [
    { id: 'C-U', schoolId: 'SCH-A', name: 'Uniformes', sortOrder: 0, active: true },
    { id: 'C-H', schoolId: 'SCH-A', name: 'Oculta', sortOrder: 1, active: false },
  ];
  const variants: Row[] = [
    { id: 'V-POLO-M', productId: 'P-POLO', label: 'M', stock: 3, sortOrder: 0 },
    { id: 'V-POLO-L', productId: 'P-POLO', label: 'L', stock: 0, sortOrder: 1 },
    { id: 'V-HID', productId: 'P-HIDDEN', label: 'U', stock: 5, sortOrder: 0 },
    { id: 'V-CAT', productId: 'P-INCAT', label: 'U', stock: 5, sortOrder: 0 },
    { id: 'V-FREE', productId: 'P-FREE', label: 'U', stock: 5, sortOrder: 0 },
  ];
  const products: Row[] = [
    {
      id: 'P-POLO',
      schoolId: 'SCH-A',
      categoryId: 'C-U',
      name: 'Polo',
      price: 12.5,
      active: true,
      firstVisibleAt: null,
    },
    {
      id: 'P-HIDDEN',
      schoolId: 'SCH-A',
      categoryId: null,
      name: 'Bufanda',
      price: 5,
      active: false,
      firstVisibleAt: null,
    },
    {
      id: 'P-INCAT',
      schoolId: 'SCH-A',
      categoryId: 'C-H',
      name: 'Chaleco',
      price: 9,
      active: true,
      firstVisibleAt: null,
    },
    {
      id: 'P-FREE',
      schoolId: 'SCH-A',
      categoryId: null,
      name: 'Medias',
      price: 0,
      active: false,
      firstVisibleAt: null,
    },
  ];
  const orderItems = [{ productId: 'P-POLO' }];
  const carts: Row[] = [{ id: 'CI-1', userId: 'u-parent', variantId: 'V-POLO-M', quantity: 1 }];

  const withRels = (p: Row) => ({
    ...p,
    category: categories.find((c) => c.id === p.categoryId) ?? null,
    variants: variants.filter((v) => v.productId === p.id),
    _count: { orderItems: orderItems.filter((i) => i.productId === p.id).length },
  });
  // The visible predicate the service sends: active, and a category that is none or active.
  const matches = (p: Row, where: Row = {}) => {
    if (where.id && where.id !== p.id) return false;
    if (where.schoolId && where.schoolId !== p.schoolId) return false;
    if (where.active !== undefined && where.active !== p.active) return false;
    if (where.OR) {
      const cat = categories.find((c) => c.id === p.categoryId);
      const okay = where.OR.some((o: Row) =>
        'categoryId' in o ? p.categoryId === null : o.category?.is?.active === true && cat?.active === true,
      );
      if (!okay) return false;
    }
    if (where.school?.organizationId) {
      const school = schools.find((s) => s.id === p.schoolId);
      if (school?.organizationId !== where.school.organizationId) return false;
    }
    return true;
  };

  const prisma: any = {
    school: {
      count: jest.fn(
        async ({ where }: any) =>
          schools.filter((s) => s.id === where.id && s.organizationId === where.organizationId).length,
      ),
      findFirst: jest.fn(async ({ where }: any) => {
        const s = schools.find((x) => x.id === where.id && x.organizationId === where.organizationId);
        return s ? { storeSettings: { status: 'OPEN', reopensAt: null } } : null;
      }),
    },
    storeManager: { count: jest.fn(async () => 0) },
    storeCategory: {
      findFirst: jest.fn(
        async ({ where }: any) => categories.find((c) => c.id === where.id && c.schoolId === where.schoolId) ?? null,
      ),
    },
    storeProduct: {
      findMany: jest.fn(async ({ where }: any) => products.filter((p) => matches(p, where)).map(withRels)),
      findFirst: jest.fn(async ({ where }: any) => {
        const p = products.find((x) => matches(x, where));
        return p ? withRels(p) : null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `P-NEW${products.length}`, categoryId: null, ...data, variants: undefined };
        products.push(row);
        return withRels(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = products.find((p) => p.id === where.id)!;
        Object.assign(row, data);
        return withRels(row);
      }),
      delete: jest.fn(async ({ where }: any) => {
        products.splice(
          products.findIndex((p) => p.id === where.id),
          1,
        );
      }),
    },
    storeOrderItem: {
      count: jest.fn(async ({ where }: any) => orderItems.filter((i) => i.productId === where.productId).length),
    },
    storeProductVariant: {
      findFirst: jest.fn(async ({ where }: any) => {
        const v = variants.find((x) => x.id === where.id);
        const p = v && products.find((x) => x.id === v.productId);
        const school = p && schools.find((s) => s.id === p.schoolId);
        if (!v || !p || school?.organizationId !== where.product.school.organizationId) return null;
        return { ...v, product: withRels(p) };
      }),
    },
    student: { findMany: jest.fn(async () => [{ id: 'S1', firstName: 'Ana', fatherName: 'P', classGroupId: null, classGroup: null }]) },
    storeCartItem: {
      findMany: jest.fn(async ({ where }: any) =>
        carts.filter((c) => c.userId === where.userId && c.variantId === where.variantId).map((c) => ({ studentId: null, ...c })),
      ),
      findFirst: jest.fn(async ({ where }: any) => {
        const row = carts.find((c) => c.id === where.id && c.userId === where.userId);
        if (!row) return null;
        const v = variants.find((x) => x.id === row.variantId)!;
        return { ...row, variant: { ...v, product: products.find((p) => p.id === v.productId) } };
      }),
      create: jest.fn(async ({ data }: any) => data),
      update: jest.fn(async ({ data }: any) => data),
      delete: jest.fn(async () => undefined),
    },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
  };
  return { prisma, products, categories, variants, carts };
}

const request = (user: unknown) => ({ user }) as never;
const admin = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };
const otherAdmin = { userId: 'u-admin2', organizationId: 'org-2', role: 'ORG_ADMIN', permissions: [] as string[] };
const sofia = {
  userId: 'u-staff',
  organizationId: 'org-1',
  role: 'STAFF',
  permissions: ['VIEW_STORE', 'OPERATE_STORE'],
};
const parent = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };

function setup(user: unknown = admin) {
  const w = world();
  return { ...w, service: new StoreService(w.prisma as never, request(user)) };
}

const newProduct = (over: Row = {}) => ({
  schoolId: 'SCH-A',
  name: 'Nuevo',
  price: 10,
  variants: [{ label: 'U', stock: 1 }],
  ...over,
});

describe('Price before showing (BR-STO-001.20)', () => {
  const message = 'Pon un precio antes de mostrar el producto.';

  it('refuses a product created visible with no price, and saves one created hidden', async () => {
    const { service, prisma } = setup();
    const err = await service.createProduct(newProduct({ price: 0 }) as never).catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(err.message).toBe(message);
    expect(prisma.storeProduct.create).not.toHaveBeenCalled();
    await expect(service.createProduct(newProduct({ price: 0, active: false }) as never)).resolves.toMatchObject({
      active: false,
    });
  });

  it('refuses showing a product with price 0, and shows it once the price is set', async () => {
    const { service, products } = setup();
    await expect(service.updateProduct({ id: 'P-FREE', active: true } as never)).rejects.toThrow(
      new BadRequestException(message),
    );
    expect(products.find((p) => p.id === 'P-FREE')!.active).toBe(false);
    await expect(service.updateProduct({ id: 'P-FREE', active: true, price: 3 } as never)).resolves.toMatchObject({
      active: true,
    });
  });

  it('lets a hidden product with price 0 be edited, and a priced one be shown', async () => {
    const { service } = setup();
    await expect(service.updateProduct({ id: 'P-FREE', name: 'Medias E2E' } as never)).resolves.toBeDefined();
    await expect(service.updateProduct({ id: 'P-HIDDEN', active: true } as never)).resolves.toMatchObject({
      active: true,
    });
  });

  it('answers 400 when the update empties the sizes', async () => {
    const { service } = setup();
    await expect(service.updateProduct({ id: 'P-POLO', variants: [] } as never)).rejects.toThrow(BadRequestException);
  });
});

describe('firstVisibleAt (BR-STO-001.18)', () => {
  it('is set on creation when visible, and stays null for a product created hidden', async () => {
    const { service } = setup();
    expect((await service.createProduct(newProduct() as never)).firstVisibleAt).toBeInstanceOf(Date);
    expect((await service.createProduct(newProduct({ active: false }) as never)).firstVisibleAt).toBeNull();
  });

  it('is set the first time it is switched on and kept when hidden and shown again', async () => {
    const { service, products } = setup();
    const hidden = products.find((p) => p.id === 'P-HIDDEN')!;
    expect(hidden.firstVisibleAt).toBeNull();
    await service.updateProduct({ id: 'P-HIDDEN', name: 'Bufanda 2' } as never);
    expect(hidden.firstVisibleAt).toBeNull();
    await service.updateProduct({ id: 'P-HIDDEN', active: true } as never);
    const first = hidden.firstVisibleAt as Date;
    expect(first).toBeInstanceOf(Date);
    await service.updateProduct({ id: 'P-HIDDEN', active: false } as never);
    await service.updateProduct({ id: 'P-HIDDEN', active: true } as never);
    expect(hidden.firstVisibleAt).toBe(first);
  });
});

describe('Hidden products and categories (BR-STO-001.11)', () => {
  it('the catalog leaves out hidden products and products of a hidden category', async () => {
    const { service } = setup(parent);
    const names = (await service.storeProducts('SCH-A')).map((p: any) => p.name);
    expect(names).toEqual(['Polo']);
    await expect(service.storeProduct('P-INCAT')).resolves.toBeNull();
    await expect(service.storeProduct('P-POLO')).resolves.toMatchObject({ id: 'P-POLO' });
  });

  it('adding to the cart a hidden product or a product of a hidden category answers 409', async () => {
    const { service } = setup(parent);
    for (const variantId of ['V-HID', 'V-CAT']) {
      const err = await service.addToCart({ variantId, quantity: 1, studentId: 'S1' } as never).catch((e) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect(err.message).toBe(errorText('store.productUnavailable'));
    }
  });

  it('updating a cart line of a hidden category answers 409', async () => {
    const { service, carts, variants } = setup(parent);
    carts.push({ id: 'CI-2', userId: 'u-parent', variantId: 'V-CAT', quantity: 1 });
    expect(variants.some((v) => v.id === 'V-CAT')).toBe(true);
    await expect(service.updateCartItem({ cartItemId: 'CI-2', quantity: 1 } as never)).rejects.toThrow(
      new ConflictException(apiError('store.productUnavailable')),
    );
  });

  it('too little stock answers 409 with the product and size, in the cart add and update', async () => {
    const { service } = setup(parent);
    await expect(service.addToCart({ variantId: 'V-POLO-M', quantity: 3, studentId: 'S1' } as never)).rejects.toThrow(
      new ConflictException(apiError('store.stockShort', { item: 'Polo (M)' })),
    );
    await expect(service.updateCartItem({ cartItemId: 'CI-1', quantity: 4 } as never)).rejects.toThrow(
      new ConflictException(apiError('store.stockShort', { item: 'Polo (M)' })),
    );
    await expect(service.addToCart({ variantId: 'V-POLO-M', quantity: 2, studentId: 'S1' } as never)).resolves.toBeDefined();
  });
});

describe('Delete (STO-001-S05)', () => {
  it('a product with order lines answers 409 and stays', async () => {
    const { service, prisma } = setup();
    await expect(service.deleteProduct('P-POLO')).rejects.toThrow(
      new ConflictException('Este producto tiene pedidos; ocúltalo en lugar de borrarlo.'),
    );
    expect(prisma.storeProduct.delete).not.toHaveBeenCalled();
  });

  it('a product without orders is deleted', async () => {
    const { service, prisma } = setup();
    await expect(service.deleteProduct('P-HIDDEN')).resolves.toBe(true);
    expect(prisma.storeProduct.delete).toHaveBeenCalledWith({ where: { id: 'P-HIDDEN' } });
  });
});

describe('Admin list (FR .12)', () => {
  it('says hasOrders and visible (product and category) and keeps the price and sizes', async () => {
    const { service } = setup();
    const rows = await service.storeProductsAdmin('SCH-A');
    const by = (id: string) => rows.find((r: any) => r.id === id) as any;
    expect(by('P-POLO')).toMatchObject({ hasOrders: true, visible: true, price: 12.5 });
    expect(by('P-POLO').variants.map((v: any) => v.label)).toEqual(['M', 'L']);
    expect(by('P-HIDDEN')).toMatchObject({ hasOrders: false, visible: false });
    expect(by('P-INCAT')).toMatchObject({ active: true, visible: false });
    expect(by('P-POLO')._count).toBeUndefined();
  });
});

describe('Access (BR-STO-001.8)', () => {
  it('a manager of school A, or an admin of another organization, gets 403 on school B and on school A', async () => {
    const manager = setup(sofia);
    await expect(manager.service.storeProductsAdmin('SCH-A')).rejects.toThrow(ForbiddenException);
    await expect(manager.service.storeCategoriesAdmin('SCH-B')).rejects.toThrow(ForbiddenException);
    const outsider = setup(otherAdmin);
    await expect(outsider.service.storeProductsAdmin('SCH-A')).rejects.toThrow(ForbiddenException);
    await expect(outsider.service.storeCategoriesAdmin('SCH-A')).rejects.toThrow(ForbiddenException);
    await expect(outsider.service.deleteProduct('P-HIDDEN')).rejects.toThrow(errorText('store.productNotFound'));
  });
});
