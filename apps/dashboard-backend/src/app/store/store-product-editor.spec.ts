// Same mocks as store-products.spec: serve the guards and permissions from source, keep better-auth's ESM out of Jest.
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

import { apiError } from '@/auth/errors';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { StoreService } from './store.service';

/**
 * STO-001-S14: the product editor's save (stock deltas, sizes, BR .20) and its stats.
 * docs/product/slices/STO-001-S14-product-editor.md
 */

type Row = Record<string, any>;

const OPEN = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY'];

function world() {
  const schools = [
    { id: 'SCH-A', organizationId: 'org-1', timezone: 'America/Panama' },
    { id: 'SCH-B', organizationId: 'org-1', timezone: 'America/Panama' },
    { id: 'SCH-X', organizationId: 'org-2', timezone: 'America/Panama' },
  ];
  let variants: Row[] = [
    { id: 'V-M', productId: 'P-POLO', label: 'M', stock: 3, sortOrder: 0 },
    { id: 'V-L', productId: 'P-POLO', label: 'L', stock: 0, sortOrder: 1 },
    { id: 'V-S', productId: 'P-POLO', label: 'S', stock: 2, sortOrder: 2 },
  ];
  let products: Row[] = [
    { id: 'P-POLO', schoolId: 'SCH-A', categoryId: null, name: 'Polo', price: 12.5, active: true, firstVisibleAt: null },
    { id: 'P-FREE', schoolId: 'SCH-A', categoryId: null, name: 'Medias', price: 0, active: false, firstVisibleAt: null },
    { id: 'P-B', schoolId: 'SCH-B', categoryId: null, name: 'Otra', price: 4, active: true, firstVisibleAt: null },
  ];
  let carts: Row[] = [{ id: 'CI-1', userId: 'u-parent', variantId: 'V-S', quantity: 1 }];
  const orders: Row[] = [
    { id: 'O-OPEN', status: 'PENDING', createdAt: new Date('2026-12-01T12:00:00Z') },
    { id: 'O-READY', status: 'READY', createdAt: new Date('2026-12-02T12:00:00Z') },
    { id: 'O-DONE', status: 'DELIVERED', createdAt: new Date('2026-06-01T12:00:00Z') },
    { id: 'O-CANCEL', status: 'CANCELLED', createdAt: new Date('2026-07-01T12:00:00Z') },
    { id: 'O-OLD', status: 'DELIVERED', createdAt: new Date('2025-12-31T12:00:00Z') },
    // 2026-01-01 04:30 UTC is still 2025-12-31 23:30 in Panama: last year for this school.
    { id: 'O-EDGE', status: 'DELIVERED', createdAt: new Date('2026-01-01T04:30:00Z') },
    { id: 'O-NEWYEAR', status: 'DELIVERED', createdAt: new Date('2026-01-01T05:30:00Z') },
  ];
  let items: Row[] = [
    { id: 'I1', orderId: 'O-OPEN', productId: 'P-POLO', variantId: 'V-M', variantLabel: 'M', quantity: 2 },
    { id: 'I2', orderId: 'O-READY', productId: 'P-POLO', variantId: 'V-M', variantLabel: 'M', quantity: 1 },
    { id: 'I3', orderId: 'O-DONE', productId: 'P-POLO', variantId: 'V-L', variantLabel: 'L', quantity: 4 },
    { id: 'I4', orderId: 'O-CANCEL', productId: 'P-POLO', variantId: 'V-L', variantLabel: 'L', quantity: 8 },
    { id: 'I5', orderId: 'O-OLD', productId: 'P-POLO', variantId: 'V-L', variantLabel: 'L', quantity: 16 },
    { id: 'I6', orderId: 'O-EDGE', productId: 'P-POLO', variantId: 'V-L', variantLabel: 'L', quantity: 32 },
    { id: 'I7', orderId: 'O-NEWYEAR', productId: 'P-POLO', variantId: 'V-L', variantLabel: 'L', quantity: 64 },
  ];

  const orderOf = (i: Row) => orders.find((o) => o.id === i.orderId)!;
  const itemMatches = (i: Row, where: Row = {}) => {
    if (where.productId && where.productId !== i.productId) return false;
    if (where.variantId?.in && !where.variantId.in.includes(i.variantId)) return false;
    const o = orderOf(i);
    const ow = where.order;
    if (ow?.status?.in && !ow.status.in.includes(o.status)) return false;
    if (ow?.status?.not && ow.status.not === o.status) return false;
    if (ow?.createdAt?.gte && o.createdAt < ow.createdAt.gte) return false;
    return true;
  };
  const withRels = (p: Row) => ({
    ...p,
    category: null,
    variants: variants.filter((v) => v.productId === p.id).sort((a, b) => a.sortOrder - b.sortOrder),
  });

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
    storeManager: {
      count: jest.fn(async ({ where }: any) => (where.userId === 'u-staff' && where.schoolId === 'SCH-A' ? 1 : 0)),
    },
    storeCategory: { findFirst: jest.fn(async () => null) },
    storeProduct: {
      findFirst: jest.fn(async ({ where }: any) => {
        const p = products.find((x) => {
          const school = schools.find((s) => s.id === x.schoolId);
          return x.id === where.id && school?.organizationId === where.school?.organizationId;
        });
        if (!p) return null;
        const school = schools.find((s) => s.id === p.schoolId);
        return { ...withRels(p), school: { timezone: school?.timezone ?? null } };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = products.find((p) => p.id === where.id)!;
        Object.assign(row, data);
        return withRels(row);
      }),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: 'P-NEW', ...data, variants: undefined };
        products.push(row);
        data.variants.create.forEach((v: Row, i: number) => variants.push({ id: `V-NEW${i}`, productId: row.id, ...v }));
        return withRels(row);
      }),
    },
    storeProductVariant: {
      findMany: jest.fn(async ({ where }: any) => variants.filter((v) => v.productId === where.productId)),
      findFirst: jest.fn(
        async ({ where }: any) => variants.find((v) => v.id === where.id && v.productId === where.productId) ?? null,
      ),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const rows = variants.filter(
          (v) =>
            v.id === where.id &&
            (where.productId === undefined || v.productId === where.productId) &&
            (where.stock?.gte === undefined || v.stock >= where.stock.gte),
        );
        for (const v of rows) {
          const { stock, ...rest } = data;
          Object.assign(v, rest);
          if (stock?.increment !== undefined) v.stock += stock.increment;
        }
        return { count: rows.length };
      }),
      create: jest.fn(async ({ data }: any) => {
        if (variants.some((v) => v.productId === data.productId && v.label === data.label)) {
          throw new Error('unique constraint');
        }
        variants.push({ id: `V-N${variants.length}`, ...data });
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        const before = variants.length;
        const gone = new Set(variants.filter((v) => where.id.in.includes(v.id) && v.productId === where.productId).map((v) => v.id));
        variants = variants.filter((v) => !gone.has(v.id));
        // The schema's cascade and set null.
        carts = carts.filter((c) => !gone.has(c.variantId));
        items.forEach((i) => {
          if (gone.has(i.variantId)) i.variantId = null;
        });
        return { count: before - variants.length };
      }),
    },
    storeOrderItem: {
      findMany: jest.fn(async ({ where }: any) => items.filter((i) => itemMatches(i, where))),
      aggregate: jest.fn(async ({ where }: any) => ({
        _sum: { quantity: items.filter((i) => itemMatches(i, where)).reduce((n, i) => n + i.quantity, 0) || null },
      })),
      groupBy: jest.fn(async ({ where }: any) => {
        const groups = new Map<string | null, number>();
        for (const i of items.filter((x) => itemMatches(x, where))) {
          groups.set(i.variantId, (groups.get(i.variantId) ?? 0) + i.quantity);
        }
        return [...groups].map(([variantId, quantity]) => ({ variantId, _sum: { quantity } }));
      }),
    },
    // Rolls back what the callback wrote when it throws, like Postgres does.
    $transaction: jest.fn(async (fn: any) => {
      const snapshot = JSON.stringify({ variants, products, carts, items });
      try {
        return await fn(prisma);
      } catch (e) {
        const s = JSON.parse(snapshot);
        variants = s.variants;
        products = s.products;
        carts = s.carts;
        items = s.items;
        throw e;
      }
    }),
  };
  return {
    prisma,
    variants: () => variants,
    products: () => products,
    carts: () => carts,
    items: () => items,
    labels: (productId = 'P-POLO') => variants.filter((v) => v.productId === productId).map((v) => v.label),
    stockOf: (label: string) => variants.find((v) => v.productId === 'P-POLO' && v.label === label)?.stock,
  };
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

function setup(user: unknown = admin) {
  const w = world();
  return { ...w, service: new StoreService(w.prisma as never, request(user)) };
}

/** The three sizes of Polo as the editor loaded them. */
const loaded = () => [
  { id: 'V-M', label: 'M', stockDelta: 0 },
  { id: 'V-L', label: 'L', stockDelta: 0 },
  { id: 'V-S', label: 'S', stockDelta: 0 },
];
const save = (service: StoreService, variants: Row[], over: Row = {}) =>
  service.updateProduct({ id: 'P-POLO', variants, ...over } as never);

describe('Stock deltas', () => {
  it('+n and -n are applied to the stock of an existing size', async () => {
    const { service, stockOf } = setup();
    await save(service, [
      { id: 'V-M', label: 'M', stockDelta: 2 },
      { id: 'V-L', label: 'L', stockDelta: 0 },
      { id: 'V-S', label: 'S', stockDelta: -2 },
    ]);
    expect(stockOf('M')).toBe(5);
    expect(stockOf('L')).toBe(0);
    expect(stockOf('S')).toBe(0);
  });

  it('a concurrent checkout between load and save keeps its decrement', async () => {
    const { service, variants, stockOf } = setup();
    variants().find((v) => v.id === 'V-M')!.stock -= 1; // the parent buys 1 after the page loaded 3
    await save(service, [{ id: 'V-M', label: 'M', stockDelta: 2 }, ...loaded().slice(1)]);
    expect(stockOf('M')).toBe(4);
  });

  it('a delta that would go below 0 answers 409 and saves nothing, product fields included', async () => {
    const { service, products, stockOf, labels } = setup();
    const err = await save(
      service,
      [
        { id: 'V-M', label: 'M', stockDelta: 5 },
        { id: 'V-L', label: 'L', stockDelta: 0 },
        { id: 'V-S', label: 'S', stockDelta: -3 },
        { label: 'XL', stock: 1 },
      ],
      { name: 'Polo nuevo', price: 99 },
    ).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect(err.message).toBe('La talla S solo tiene 2 unidades; recarga para ver el inventario actual.');
    expect(stockOf('M')).toBe(3);
    expect(labels()).toEqual(['M', 'L', 'S']);
    expect(products().find((p) => p.id === 'P-POLO')).toMatchObject({ name: 'Polo', price: 12.5 });
  });

  it('an absolute stock on an existing size answers 400', async () => {
    const { service, stockOf } = setup();
    await expect(save(service, [{ id: 'V-M', label: 'M', stock: 9 }, ...loaded().slice(1)])).rejects.toThrow(
      BadRequestException,
    );
    expect(stockOf('M')).toBe(3);
  });

  it('a new size takes its starting stock, and a delta on a new size answers 400', async () => {
    const { service, stockOf } = setup();
    await save(service, [...loaded(), { label: 'XL', stock: 7 }]);
    expect(stockOf('XL')).toBe(7);
    await expect(save(service, [...loaded(), { label: 'XXL', stockDelta: 1 }])).rejects.toThrow(BadRequestException);
  });

  it('a size of another product answers 403', async () => {
    const { service } = setup();
    await expect(save(service, [{ id: 'V-ELSEWHERE', label: 'Z', stockDelta: 0 }])).rejects.toThrow(ForbiddenException);
  });
});

describe('Sizes', () => {
  it('a duplicate label (case and spaces ignored) answers 400', async () => {
    const { service, labels } = setup();
    const err = await save(service, [...loaded(), { label: '  m ', stock: 1 }]).catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(err.message).toBe('Ya existe la talla m.');
    expect(labels()).toEqual(['M', 'L', 'S']);
  });

  it('no sizes and a blank label answer 400', async () => {
    const { service } = setup();
    await expect(save(service, [])).rejects.toThrow(new BadRequestException('Agrega al menos una talla.'));
    await expect(save(service, [...loaded(), { label: '   ', stock: 0 }])).rejects.toThrow(BadRequestException);
  });

  it('removing a size that open orders need answers 409 with the count, and nothing is saved', async () => {
    const { service, labels } = setup();
    const err = await save(service, [loaded()[1], loaded()[2]]).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect(err.message).toBe('La talla M está en 2 pedidos abiertos; entrégalos o cancélalos antes de quitarla.');
    expect(labels()).toEqual(['M', 'L', 'S']);
  });

  it('removing a size that only appears in delivered or cancelled orders works and keeps variantLabel', async () => {
    const { service, labels, items } = setup();
    await save(service, [loaded()[0], loaded()[2]]);
    expect(labels()).toEqual(['M', 'S']);
    const lines = items().filter((i) => i.productId === 'P-POLO' && i.variantLabel === 'L');
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((i) => i.variantId === null)).toBe(true);
  });

  it('removing a size that is in carts deletes the cart lines', async () => {
    const { service, carts, labels } = setup();
    await save(service, [loaded()[0], loaded()[1]]);
    expect(labels()).toEqual(['M', 'L']);
    expect(carts()).toEqual([]);
  });

  it('sortOrder follows the order sent', async () => {
    const { service, variants } = setup();
    await save(service, [loaded()[2], { label: 'XL', stock: 0 }, loaded()[0], loaded()[1]]);
    const by = (label: string) => variants().find((v) => v.productId === 'P-POLO' && v.label === label)!.sortOrder;
    expect([by('S'), by('XL'), by('M'), by('L')]).toEqual([0, 1, 2, 3]);
  });

  it('two sizes can swap labels in one save', async () => {
    const { service, stockOf } = setup();
    await save(service, [
      { id: 'V-M', label: 'L', stockDelta: 0 },
      { id: 'V-L', label: 'M', stockDelta: 0 },
      loaded()[2],
    ]);
    expect(stockOf('L')).toBe(3);
    expect(stockOf('M')).toBe(0);
  });

  it('a new product with a duplicate label answers 400', async () => {
    const { service, prisma } = setup();
    await expect(
      service.createProduct({
        schoolId: 'SCH-A',
        name: 'Nuevo',
        price: 1,
        variants: [
          { label: 'S', stock: 0 },
          { label: 's', stock: 0 },
        ],
      } as never),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.storeProduct.create).not.toHaveBeenCalled();
  });
});

describe('Name and price (BR-STO-001.20)', () => {
  it('a blank name answers 400', async () => {
    const { service } = setup();
    await expect(service.updateProduct({ id: 'P-POLO', name: '   ' } as never)).rejects.toThrow(
      new BadRequestException('Escribe el nombre del producto.'),
    );
    await expect(
      service.createProduct({ schoolId: 'SCH-A', name: ' ', price: 1, variants: [{ label: 'U', stock: 0 }] } as never),
    ).rejects.toThrow(BadRequestException);
  });

  it('a price of 0 on a product that is already visible, with no active in the payload, answers 400', async () => {
    const { service, products } = setup();
    await expect(service.updateProduct({ id: 'P-POLO', price: 0 } as never)).rejects.toThrow(
      new BadRequestException('Pon un precio antes de mostrar el producto.'),
    );
    expect(products().find((p) => p.id === 'P-POLO')!.price).toBe(12.5);
  });

  it('a hidden product with price 0 saves, and hiding it with the price lets the price be 0', async () => {
    const { service } = setup();
    await expect(service.updateProduct({ id: 'P-FREE', price: 0, name: 'Medias 2' } as never)).resolves.toBeDefined();
    await expect(service.updateProduct({ id: 'P-POLO', price: 0, active: false } as never)).resolves.toMatchObject({
      active: false,
    });
  });
});

describe('Stats', () => {
  it('counts units sold this year without cancelled orders or last year, cut at the school midnight', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-10T15:00:00Z') });
    try {
      const { service } = setup();
      const stats = await service.productStats('P-POLO');
      // M 2+1 open, L 4 delivered this year + 64 after the Panama new year; 8 cancelled, 16 + 32 last year.
      expect(stats.soldThisYear).toBe(2 + 1 + 4 + 64);
    } finally {
      jest.useRealTimers();
    }
  });

  it('counts open orders in the three open stages, in total and per size, and the total stock', async () => {
    const { service } = setup();
    const stats = await service.productStats('P-POLO');
    expect(stats.inOpenOrders).toBe(3);
    expect(stats.openBySize).toEqual({ 'V-M': 3 });
    expect(stats.totalStock).toBe(5);
    expect(OPEN).toContain('READY');
  });

  it('a manager of another school and an admin of another organization get 403 or 404, an unknown product 404', async () => {
    await expect(setup(sofia).service.productStats('P-B')).rejects.toThrow(ForbiddenException);
    await expect(setup(otherAdmin).service.productStats('P-POLO')).rejects.toThrow(NotFoundException);
    await expect(setup().service.productStats('P-NOPE')).rejects.toThrow(
      new NotFoundException(apiError('store.productNotFound')),
    );
    await expect(setup(sofia).service.productStats('P-POLO')).resolves.toMatchObject({ totalStock: 5 });
  });

  it('the update of another school product answers 403 for a manager of this one', async () => {
    await expect(setup(sofia).service.updateProduct({ id: 'P-B', name: 'x' } as never)).rejects.toThrow(
      ForbiddenException,
    );
  });
});
