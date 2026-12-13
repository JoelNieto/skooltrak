// The `@/auth` barrel pulls in better-auth's ESM build, which this Jest setup can't parse; serve the guards and
// the Perm enum from source (as store-switch.spec does).
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../schools/schools.service', () => ({ SchoolsService: class {}, RESERVED_SLUGS: new Set(['manage']) }));

import { ConflictException, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '@/auth';
import { StoreManageController } from './store-manage.controller';
import { StoreManageService } from './store-manage.service';
import { rankLowStock, schoolStoreRange } from './store-summary';
import { StoreSummaryService } from './store-summary.service';

/**
 * STO-001-S13: the Resumen of a store. docs/product/slices/STO-001-S13-resumen.md
 * Runs the real service against an in-memory stand-in for the Prisma queries it makes.
 */

// Wed 2026-12-09 12:00 in Panama (UTC-5, no DST).
const NOW = new Date('2026-12-09T17:00:00.000Z');

type Order = {
  id: string;
  schoolId: string;
  number: number;
  userId: string;
  total: number;
  status: string;
  paymentStatus: string;
  deliveryMethod?: string;
  createdAt: Date;
  deliveredAt: Date | null;
  items: { productId: string; variantId: string | null; quantity: number; unitPrice: number }[];
};

const people: Record<string, any> = {
  'u-parent': { id: 'u-parent', name: 'Ángela Pérez', firstName: 'Ángela', lastName: 'Pérez' },
};

function world(timezone = 'America/Panama') {
  const schools: Record<string, any> = {
    'SCH-A': { id: 'SCH-A', organizationId: 'org-1', name: 'Colegio A', timezone, currencyCode: 'USD', storeSettings: { status: 'OPEN', reopensAt: null } },
    'SCH-B': { id: 'SCH-B', organizationId: 'org-1', name: 'Colegio B', timezone, currencyCode: 'USD', storeSettings: { status: 'OPEN', reopensAt: null } },
    'SCH-OFF': { id: 'SCH-OFF', organizationId: 'org-1', name: 'Apagada', timezone, currencyCode: 'USD', storeSettings: null },
    'SCH-X': { id: 'SCH-X', organizationId: 'org-2', name: 'Otro', timezone, currencyCode: 'USD', storeSettings: { status: 'OPEN', reopensAt: null } },
  };
  const managers = [{ schoolId: 'SCH-A', userId: 'u-staff' }];
  const orders: Order[] = [];
  let n = 0;
  const add = (o: Partial<Order> = {}): Order => {
    n += 1;
    const row: Order = {
      id: `O${n}`,
      schoolId: 'SCH-A',
      number: n,
      userId: 'u-parent',
      total: 20,
      status: 'PENDING',
      paymentStatus: 'PENDING',
      deliveryMethod: 'PICKUP',
      createdAt: new Date(NOW.getTime() - n * 3_600_000),
      deliveredAt: null,
      items: [{ productId: 'P1', variantId: 'V1', quantity: 1, unitPrice: 20 }],
      ...o,
    };
    orders.push(row);
    return row;
  };
  const products: Record<string, any> = {
    P1: { id: 'P1', schoolId: 'SCH-A', name: 'Polo', active: true, category: null },
    P2: { id: 'P2', schoolId: 'SCH-A', name: 'Gorra', active: true, category: null },
    P3: { id: 'P3', schoolId: 'SCH-A', name: 'Oculto', active: false, category: null },
    P4: { id: 'P4', schoolId: 'SCH-A', name: 'Suéter', active: true, category: { active: false } },
    P5: { id: 'P5', schoolId: 'SCH-A', name: 'Agenda', active: true, category: { active: true } },
  };
  const charges: { schoolId: string; source: string; cancelledAt: Date | null; netAmount: number; paidAmount: number }[] = [];
  const variants: any[] = [];
  const addVariant = (productId: string, label: string, stock: number) =>
    variants.push({ id: `V-${productId}-${label}`, productId, label, stock });

  const statusOk = (status: string, f: any) => {
    if (f === undefined) return true;
    if (typeof f === 'string') return f === status;
    if (f.in) return f.in.includes(status);
    if (f.not) return f.not !== status;
    return true;
  };
  const matches = (o: Order, w: any): boolean => {
    if (w.schoolId && w.schoolId !== o.schoolId) return false;
    if (!statusOk(o.status, w.status)) return false;
    if (w.createdAt?.gte && o.createdAt < w.createdAt.gte) return false;
    if (w.deliveredAt?.gte && !(o.deliveredAt && o.deliveredAt >= w.deliveredAt.gte)) return false;
    if (w.deliveryMethod && w.deliveryMethod !== o.deliveryMethod) return false;
    if (w.paymentStatus && w.paymentStatus !== o.paymentStatus) return false;
    return true;
  };
  const visible = (p: any, w: any) =>
    p.schoolId === w.schoolId && p.active === w.active && (!p.category || p.category.active);

  const prisma: any = {
    school: {
      count: jest.fn(async ({ where }: any) =>
        Object.values(schools).filter((s) => s.id === where.id && s.organizationId === where.organizationId).length,
      ),
      findFirst: jest.fn(async ({ where }: any) => {
        const s = schools[where.id];
        return s && s.organizationId === where.organizationId ? s : null;
      }),
    },
    storeManager: {
      count: jest.fn(async ({ where }: any) =>
        managers.filter((m) => m.schoolId === where.schoolId && m.userId === where.userId).length,
      ),
    },
    storeOrder: {
      groupBy: jest.fn(async ({ where }: any) => {
        const counts = new Map<string, number>();
        for (const o of orders.filter((x) => matches(x, where))) counts.set(o.status, (counts.get(o.status) ?? 0) + 1);
        return [...counts].map(([status, c]) => ({ status, _count: { _all: c } }));
      }),
      count: jest.fn(async ({ where }: any) => orders.filter((o) => matches(o, where)).length),
      aggregate: jest.fn(async ({ where }: any) => {
        const hit = orders.filter((o) => matches(o, where));
        return { _sum: { total: hit.length ? hit.reduce((s, o) => s + o.total, 0) : null }, _count: { _all: hit.length } };
      }),
      findMany: jest.fn(async ({ where, orderBy, take }: any) => {
        expect(orderBy[0]).toEqual({ createdAt: 'asc' });
        return orders
          .filter((o) => matches(o, where))
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .slice(0, take)
          .map((o) => ({ ...o, user: people[o.userId] }));
      }),
    },
    storeProductVariant: {
      findMany: jest.fn(async ({ where }: any) =>
        variants
          .filter((v) => v.stock >= where.stock.gte && v.stock <= where.stock.lte)
          .filter((v) => visible(products[v.productId], where.product))
          .map((v) => ({ label: v.label, stock: v.stock, product: { id: v.productId, name: products[v.productId].name } })),
      ),
    },
    // The SQL: per product, units and Σ quantity × unit price over this school's orders from the month start that
    // aren't cancelled, whatever happened to the variant; top 5 by units.
    $queryRaw: jest.fn(async (sql: TemplateStringsArray, schoolId: string, monthStart: Date, limit: number) => {
      // The owed aggregate (S19): this school's STORE_ORDER charges, not cancelled, with something left.
      if (sql.join('?').includes('"charges"')) {
        const open = charges.filter(
          (c) => c.schoolId === schoolId && c.source === 'STORE_ORDER' && !c.cancelledAt && c.netAmount > c.paidAmount,
        );
        return [{ owed: String(open.reduce((sum, c) => sum + c.netAmount - c.paidAmount, 0)), orders: open.length }];
      }
      const by = new Map<string, { units: number; amount: number }>();
      for (const o of orders) {
        if (o.schoolId !== schoolId || o.createdAt < monthStart || o.status === 'CANCELLED') continue;
        for (const i of o.items) {
          const cur = by.get(i.productId) ?? { units: 0, amount: 0 };
          by.set(i.productId, { units: cur.units + i.quantity, amount: cur.amount + i.quantity * i.unitPrice });
        }
      }
      return [...by]
        .sort((a, b) => b[1].units - a[1].units || b[1].amount - a[1].amount)
        .slice(0, limit)
        .map(([productId, v]) => ({ productId, productName: products[productId].name, units: v.units, amount: String(v.amount) }));
    }),
  };
  return { prisma, schools, orders, add, products, addVariant, charges };
}

const request = (user: unknown) => ({ user }) as never;
const admin = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };
const otherAdmin = { userId: 'u-admin2', organizationId: 'org-2', role: 'ORG_ADMIN', permissions: [] as string[] };
const sofia = { userId: 'u-staff', organizationId: 'org-1', role: 'STAFF', permissions: ['VIEW_STORE', 'OPERATE_STORE'] };
const buyer = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };

const summaryOf = (w: ReturnType<typeof world>, user: unknown, schoolId = 'SCH-A') =>
  new StoreSummaryService(w.prisma as never, request(user)).summary(schoolId);

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
});
afterEach(() => {
  jest.useRealTimers();
});

describe('School calendar (FRD §6)', () => {
  it('Panama: the month starts at local midnight and "ayer" at yesterday local midnight', () => {
    const r = schoolStoreRange(NOW, 'America/Panama');
    expect(r.monthStart.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(r.todayStart.toISOString()).toBe('2026-12-09T05:00:00.000Z');
    expect(r.yesterdayStart.toISOString()).toBe('2026-12-08T05:00:00.000Z');
  });

  it('Tokyo: the same instant is already a different day, so the boundaries move', () => {
    const r = schoolStoreRange(new Date('2026-11-30T15:45:00.000Z'), 'Asia/Tokyo'); // 2026-12-01 00:45 JST
    expect(r.monthStart.toISOString()).toBe('2026-11-30T15:00:00.000Z');
    expect(r.yesterdayStart.toISOString()).toBe('2026-11-29T15:00:00.000Z');
  });

  it('23:30 local on the last day of the month counts in that month although UTC already says the next one', async () => {
    jest.setSystemTime(new Date('2026-12-01T04:45:00.000Z')); // Nov 30 23:45 in Panama
    const w = world();
    w.add({ createdAt: new Date('2026-12-01T04:30:00.000Z') }); // Nov 30 23:30 local, Dec 1 04:30 UTC
    w.add({ createdAt: new Date('2026-11-01T04:30:00.000Z') }); // Oct 31 23:30 local: last month, though UTC says Nov
    const s = await summaryOf(w, admin);
    expect(s.tiles.salesOrders).toBe(1);
  });

  it('Tokyo: an order at 00:30 local on the 1st belongs to the new month, and 23:30 on the 30th does not', async () => {
    jest.setSystemTime(new Date('2026-11-30T15:45:00.000Z')); // Dec 1 00:45 JST
    const w = world('Asia/Tokyo');
    w.add({ createdAt: new Date('2026-11-30T15:30:00.000Z') }); // Dec 1 00:30 JST
    w.add({ createdAt: new Date('2026-11-30T14:30:00.000Z') }); // Nov 30 23:30 JST
    const s = await summaryOf(w, admin);
    expect(s.tiles.salesOrders).toBe(1);
  });

  it('"nuevos desde ayer" starts at yesterday local midnight', async () => {
    const w = world();
    w.add({ createdAt: new Date('2026-12-08T04:59:00.000Z') }); // Dec 7 23:59 local: before
    w.add({ createdAt: new Date('2026-12-08T05:01:00.000Z') }); // Dec 8 00:01 local: since
    w.add({ createdAt: new Date('2026-12-09T10:00:00.000Z') });
    const s = await summaryOf(w, admin);
    expect(s.tiles.newSinceYesterday).toBe(2);
    expect(s.tiles.toPrepare).toBe(3);
  });
});

describe('Tiles and Ventas (FR-STO-001.9)', () => {
  function sofiasStore() {
    const w = world();
    w.add({ status: 'PENDING' });
    w.add({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    w.add({ status: 'PROCESSING', paymentStatus: 'PAID' });
    w.add({ status: 'READY' });
    w.add({ status: 'DELIVERED', deliveredAt: new Date('2026-12-09T14:00:00.000Z'), paymentStatus: 'PAID' });
    w.add({ status: 'CANCELLED' });
    return w;
  }

  it('counts how many of the Listos go to classrooms (S17)', async () => {
    const w = sofiasStore();
    w.add({ status: 'READY', deliveryMethod: 'CLASSROOM' });
    w.add({ status: 'PENDING', deliveryMethod: 'CLASSROOM' });
    const s = await summaryOf(w, sofia);
    expect(s.tiles).toMatchObject({ ready: 2, readyClassroom: 1 });
  });

  it('counts Por preparar (Nuevo + Preparando), Listos, Entregados hoy and Ventas without the cancelled order', async () => {
    const s = await summaryOf(sofiasStore(), sofia);
    expect(s.status).toBe('OPEN');
    expect(s.currencyCode).toBe('USD');
    expect(s.tiles).toMatchObject({
      toPrepare: 3,
      ready: 1,
      deliveredToday: 1,
      salesOrders: 5,
      salesPaid: 3,
      salesTotal: 100,
    });
  });

  it('leaves last month out of Ventas, and yesterday\'s deliveries out of Entregados hoy', async () => {
    const w = world();
    w.add({ createdAt: new Date('2026-11-30T12:00:00.000Z'), status: 'DELIVERED', deliveredAt: new Date('2026-12-08T20:00:00.000Z') });
    w.add({ status: 'PENDING' });
    const s = await summaryOf(w, admin);
    expect(s.tiles.salesOrders).toBe(1);
    expect(s.tiles.deliveredToday).toBe(0);
  });

  it('counts unpaid PENDING orders in Ventas, and "pagados" only PAID', async () => {
    const w = world();
    w.add({ status: 'PENDING', paymentStatus: 'PENDING' });
    w.add({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    const s = await summaryOf(w, admin);
    expect(s.tiles).toMatchObject({ salesOrders: 2, salesPaid: 1, salesTotal: 40 });
  });

  it('is all zeros for a store with no orders', async () => {
    const s = await summaryOf(world(), admin);
    expect(s.tiles).toEqual({
      toPrepare: 0,
      newSinceYesterday: 0,
      ready: 0,
      readyClassroom: 0,
      deliveredToday: 0,
      salesTotal: 0,
      salesOrders: 0,
      salesPaid: 0,
      owed: { total: 0, orders: 0 },
    });
    expect(s.oldestOpen).toEqual([]);
    expect(s.lowStock).toEqual([]);
    expect(s.bestSellers).toEqual([]);
  });

  it('listSchools counts the same orders this month as Ventas', async () => {
    const w = sofiasStore();
    w.add({ createdAt: new Date('2026-11-30T12:00:00.000Z') });
    const prisma = {
      ...w.prisma,
      school: {
        findMany: jest.fn(async () => [{ ...w.schools['SCH-A'], shortName: 'A', logo: '', slug: 'a', storeManagers: [] }]),
      },
      storeOrder: {
        groupBy: jest.fn(async ({ where }: any) => {
          const hit = where.OR
            ? w.orders.filter(
                (o) =>
                  where.OR.some((alt: any) => alt.schoolId === o.schoolId && o.createdAt >= alt.createdAt.gte) &&
                  o.status !== where.status.not,
              )
            : w.orders.filter((o) => where.status.in.includes(o.status));
          return hit.length ? [{ schoolId: 'SCH-A', _count: { _all: hit.length } }] : [];
        }),
      },
    };
    const manage = new StoreManageService(prisma as never, { getLogoUrl: jest.fn() } as never, request(admin));
    const [row] = await manage.listSchools();
    const s = await summaryOf(w, admin);
    expect(row.ordersThisMonth).toBe(s.tiles.salesOrders);
    expect(row.ordersThisMonth).toBe(5);
  });
});

describe('Por cobrar en cuentas familiares (FR-STO-001.9, S19)', () => {
  const charge = (w: ReturnType<typeof world>, c: Partial<(typeof w.charges)[number]> = {}) =>
    w.charges.push({ schoolId: 'SCH-A', source: 'STORE_ORDER', cancelledAt: null, netAmount: 25, paidAmount: 0, ...c });

  it('sums what is left of this school\'s store-order charges and counts them', async () => {
    const w = world();
    charge(w);
    charge(w, { netAmount: 40, paidAmount: 15 }); // partly paid: 25 left
    charge(w, { netAmount: 30, paidAmount: 30 }); // paid: nothing left, not counted
    const s = await summaryOf(w, admin);
    expect(s.tiles.owed).toEqual({ total: 50, orders: 2 });
  });

  it('leaves out cancelled charges, other sources and another school\'s charges', async () => {
    const w = world();
    charge(w);
    charge(w, { cancelledAt: new Date(NOW) });
    charge(w, { source: 'FEE' });
    charge(w, { schoolId: 'SCH-B' });
    const s = await summaryOf(w, admin);
    expect(s.tiles.owed).toEqual({ total: 25, orders: 1 });
  });

  it('is null for a manager, and the aggregate is not even queried', async () => {
    const w = world();
    charge(w);
    const s = await summaryOf(w, sofia);
    expect(s.tiles.owed).toBeNull();
    expect(w.prisma.$queryRaw.mock.calls.some((c: any[]) => c[0].join('?').includes('"charges"'))).toBe(false);
  });

  it('sends familyAccountEnabled for the hiding rule', async () => {
    const w = world();
    expect((await summaryOf(w, admin)).familyAccountEnabled).toBe(false);
    w.schools['SCH-A'].storeSettings.chargeToAccountEnabled = true;
    expect((await summaryOf(w, admin)).familyAccountEnabled).toBe(true);
  });

  it('refuses another organization\'s admin', async () => {
    await expect(summaryOf(world(), otherAdmin)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('Oldest open orders', () => {
  it('lists the 5 oldest of Nuevo, Preparando and Listo, oldest first, with their forward step', async () => {
    const w = world();
    const day = (d: number) => new Date(`2026-12-0${d}T15:00:00.000Z`);
    w.add({ status: 'PENDING', createdAt: day(1) });
    w.add({ status: 'PROCESSING', createdAt: day(2) });
    w.add({ status: 'READY', createdAt: day(3) });
    w.add({ status: 'DELIVERED', createdAt: day(1), deliveredAt: day(2) });
    w.add({ status: 'CANCELLED', createdAt: day(1) });
    w.add({ status: 'CONFIRMED', createdAt: day(4) });
    w.add({ status: 'PENDING', createdAt: day(5) });
    w.add({ status: 'PENDING', createdAt: day(6) });
    const s = await summaryOf(w, admin);
    expect(s.oldestOpen).toHaveLength(5);
    expect(s.oldestOpen.map((o) => o.status)).toEqual(['PENDING', 'PROCESSING', 'READY', 'CONFIRMED', 'PENDING']);
    expect(s.oldestOpen.map((o) => o.actions.forward)).toEqual(['PROCESSING', 'READY', 'DELIVERED', 'PROCESSING', 'PROCESSING']);
    expect(s.oldestOpen.some((o) => ['DELIVERED', 'CANCELLED'].includes(o.status))).toBe(false);
    expect(s.oldestOpen[0]).toMatchObject({ numberLabel: 'T-0001', buyer: { name: 'Ángela Pérez' }, total: 20 });
  });
});

describe('Low stock (BR-STO-001.18)', () => {
  it('lists 0-5 units of products a buyer sees, Agotado first, then fewest units, then name', async () => {
    const w = world();
    w.addVariant('P1', 'M', 3);
    w.addVariant('P1', 'L', 6);
    w.addVariant('P2', 'Única', 0);
    w.addVariant('P3', 'S', 0); // inactive product
    w.addVariant('P4', 'S', 0); // inactive category
    w.addVariant('P5', 'S', 3); // visible, tied with Polo M: by name
    const s = await summaryOf(w, admin);
    expect(s.lowStock.map((r) => `${r.productName} · ${r.variantLabel} · ${r.stock}`)).toEqual([
      'Gorra · Única · 0',
      'Agenda · S · 3',
      'Polo · M · 3',
    ]);
    expect(s.lowStockMore).toBe(false);
  });

  it('caps at 8 rows and says there are more', () => {
    const rows = Array.from({ length: 11 }, (_, i) => ({
      productId: `P${i}`,
      productName: `Producto ${String(i).padStart(2, '0')}`,
      variantLabel: 'M',
      stock: i % 6,
    }));
    const { rows: shown, more } = rankLowStock(rows);
    expect(shown).toHaveLength(8);
    expect(more).toBe(true);
    expect(shown[0].stock).toBe(0);
    expect(rankLowStock(rows.slice(0, 8)).more).toBe(false);
  });

  it('leaves out 6 and more', () => {
    expect(rankLowStock([{ productId: 'P', productName: 'A', variantLabel: 'M', stock: 6 }]).rows).toEqual([]);
  });
});

describe('Best sellers', () => {
  it('groups by product, counts a line whose variant was deleted, leaves out cancelled orders, top 5 by units', async () => {
    const w = world();
    const line = (productId: string, quantity: number, unitPrice = 10, variantId: string | null = 'V') => ({
      productId,
      variantId,
      quantity,
      unitPrice,
    });
    w.add({ items: [line('P1', 2, 15), line('P2', 1, 8)] });
    w.add({ items: [line('P1', 3, 15, null)] }); // variant deleted
    w.add({ status: 'CANCELLED', items: [line('P2', 50)] });
    w.add({ createdAt: new Date('2026-11-20T12:00:00.000Z'), items: [line('P2', 40)] }); // last month
    const s = await summaryOf(w, admin);
    expect(s.bestSellers).toEqual([
      { productId: 'P1', productName: 'Polo', units: 5, amount: 75 },
      { productId: 'P2', productName: 'Gorra', units: 1, amount: 8 },
    ]);
  });

  it('asks the database once, grouped by product, for non-cancelled orders of the school from the month start', async () => {
    const w = world();
    await summaryOf(w, sofia);
    expect(w.prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const [sql, schoolId, monthStart, limit] = w.prisma.$queryRaw.mock.calls[0];
    const text = sql.join('?');
    expect(text).toContain('GROUP BY i."productId"');
    expect(text).toContain("o.\"status\" <> 'CANCELLED'");
    expect(text).toContain('SUM(i."quantity" * i."unitPrice")');
    expect([schoolId, (monthStart as Date).toISOString(), limit]).toEqual(['SCH-A', '2026-12-01T05:00:00.000Z', 5]);
  });
});

describe('Access (BR-STO-001.8)', () => {
  it('an admin and the manager of that school get it', async () => {
    await expect(summaryOf(world(), admin)).resolves.toMatchObject({ schoolId: 'SCH-A' });
    await expect(summaryOf(world(), sofia)).resolves.toMatchObject({ schoolId: 'SCH-A' });
  });

  it('a manager of school A gets 403 on school B', async () => {
    await expect(summaryOf(world(), sofia, 'SCH-B')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('an admin of another organization gets 403', async () => {
    await expect(summaryOf(world(), otherAdmin)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('a store that is off answers 409 "La tienda está apagada."', async () => {
    const w = world();
    const err = await summaryOf(w, admin, 'SCH-OFF').catch((e) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect(err.message).toBe('La tienda está apagada.');
    w.schools['SCH-B'].storeSettings = { status: 'OFF', reopensAt: null };
    await expect(summaryOf(w, admin, 'SCH-B')).rejects.toBeInstanceOf(ConflictException);
  });

  it('a draft store answers, with its status so the page can show the banner', async () => {
    const w = world();
    w.schools['SCH-A'].storeSettings = { status: 'DRAFT', reopensAt: null };
    await expect(summaryOf(w, admin)).resolves.toMatchObject({ status: 'DRAFT' });
  });

  it('a buyer without MANAGE_STORE or OPERATE_STORE is refused by the permission guard', async () => {
    const guard = new PermissionsGuard(new Reflector());
    const run = (user: unknown) =>
      guard.canActivate({
        getType: () => 'http',
        getHandler: () => StoreManageController.prototype.summary,
        getClass: () => StoreManageController,
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
      } as unknown as ExecutionContext);
    const allowed = async (user: unknown) => {
      try {
        return !!(await run(user));
      } catch {
        return false;
      }
    };
    expect(await allowed(buyer)).toBe(false);
    expect(await allowed(sofia)).toBe(true);
  });
});
