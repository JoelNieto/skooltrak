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

import { apiError } from '@/auth/errors';
import { BadRequestException, ConflictException, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '@/auth';
import { RESERVED_SLUGS } from '../schools/schools.service';
import { StoreManageController } from './store-manage.controller';
import { StoreManageService } from './store-manage.service';
import { StorePublicService } from './store-public.service';
import { StoreService } from './store.service';
import { effectiveStoreStatus } from './store-access';

jest.mock('../schools/schools.service', () => ({ SchoolsService: class {}, RESERVED_SLUGS: new Set(['manage']) }));

/**
 * STO-001-S02: the activation assistant, open and pause, Configuración and the store link.
 * docs/product/slices/STO-001-S02-activation-assistant.md
 */

type Status = 'DRAFT' | 'OPEN' | 'PAUSED' | 'OFF';
type Row = {
  schoolId: string;
  status: Status;
  name: string;
  description: string | null;
  pickupEnabled: boolean;
  pickupLocation: string | null;
  pickupHours: string | null;
  cardEnabled: boolean;
  chargeToAccountEnabled?: boolean;
  pauseMessage: string | null;
  reopensAt: Date | null;
  openedAt: Date | null;
};

const day = 86_400_000;
const row = (schoolId: string, status: Status, extra: Partial<Row> = {}): Row => ({
  schoolId,
  status,
  name: 'Tienda',
  description: null,
  pickupEnabled: true,
  pickupLocation: null,
  pickupHours: null,
  cardEnabled: true,
  pauseMessage: null,
  reopensAt: null,
  openedAt: null,
  ...extra,
});

// Org 1: SCH-OFF (no row, no short name), SCH-DRAFT (link, one product), SCH-BARE (draft, no link, no product),
// SCH-OPEN, SCH-PAUSED (return date in the past), SCH-PAUSED-FUTURE. Org 2: SCH-OTHER.
function world() {
  const schools = [
    { id: 'SCH-OFF', organizationId: 'org-1', slug: 'apagada', name: 'Colegio Apagado', shortName: '' },
    { id: 'SCH-DRAFT', organizationId: 'org-1', slug: 'borrador', name: 'Borrador', shortName: 'BO' },
    { id: 'SCH-BARE', organizationId: 'org-1', slug: null as string | null, name: 'Sin enlace', shortName: 'SE' },
    { id: 'SCH-OPEN', organizationId: 'org-1', slug: 'abierta', name: 'Abierta', shortName: 'AB' },
    { id: 'SCH-PAUSED', organizationId: 'org-1', slug: 'pausa', name: 'Pausa', shortName: 'PA' },
    { id: 'SCH-FUTURE', organizationId: 'org-1', slug: 'futura', name: 'Futura', shortName: 'FU' },
    { id: 'SCH-OTHER', organizationId: 'org-2', slug: 'otra', name: 'Otra', shortName: 'OT' },
  ].map((s) => ({ ...s, timezone: 'America/Panama' }));
  const settings: Record<string, Row> = {
    'SCH-DRAFT': row('SCH-DRAFT', 'DRAFT'),
    'SCH-BARE': row('SCH-BARE', 'DRAFT'),
    'SCH-OPEN': row('SCH-OPEN', 'OPEN', { openedAt: new Date('2026-01-01') }),
    'SCH-PAUSED': row('SCH-PAUSED', 'PAUSED', {
      pauseMessage: 'Vuelve pronto',
      reopensAt: new Date(Date.now() - day),
    }),
    'SCH-FUTURE': row('SCH-FUTURE', 'PAUSED', {
      pauseMessage: 'Vacaciones',
      reopensAt: new Date(Date.now() + 10 * day),
    }),
    'SCH-OTHER': row('SCH-OTHER', 'OPEN'),
  };
  // A product counts when it is active, in no category or an active one, and a variant has stock.
  type Product = {
    id: string;
    schoolId: string;
    active: boolean;
    category: { active: boolean } | null;
    stocks: number[];
  };
  const products: Product[] = [{ id: 'P-DRAFT', schoolId: 'SCH-DRAFT', active: true, category: null, stocks: [0, 3] }];
  const school = (s: (typeof schools)[number]) => ({ ...s, storeSettings: settings[s.id] ?? null, storeManagers: [] });

  const prisma = {
    school: {
      findFirst: jest.fn(async ({ where }: any) => {
        const s = schools.find(
          (x) =>
            (!where.id || where.id === x.id) &&
            (!where.organizationId || where.organizationId === x.organizationId) &&
            (!where.slug || where.slug === x.slug) &&
            (!where.NOT?.id || where.NOT.id !== x.id) &&
            (!where.storeSettings?.is?.status?.in ||
              (settings[x.id] && where.storeSettings.is.status.in.includes(settings[x.id].status))),
        );
        return s ? school(s) : null;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        schools.filter((x) => x.organizationId === where.organizationId).map(school),
      ),
      count: jest.fn(
        async ({ where }: any) =>
          schools.filter((x) => x.id === where.id && x.organizationId === where.organizationId).length,
      ),
      update: jest.fn(async ({ where, data }: any) => {
        Object.assign(schools.find((x) => x.id === where.id)!, data);
      }),
    },
    storeManager: { count: jest.fn(async () => 0) },
    storeReopenSubscription: { count: jest.fn(async () => 0), findMany: jest.fn(async () => []) },
    storeSettings: {
      upsert: jest.fn(async ({ where, create, update }: any) => {
        settings[where.schoolId] = settings[where.schoolId]
          ? { ...settings[where.schoolId], ...update }
          : { ...row(where.schoolId, 'DRAFT'), ...create };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        settings[where.schoolId] = { ...settings[where.schoolId], ...data };
        return settings[where.schoolId];
      }),
    },
    storeProduct: {
      count: jest.fn(
        async ({ where }: any) =>
          products.filter(
            (p) =>
              p.schoolId === where.schoolId &&
              p.active &&
              (!p.category || p.category.active) &&
              p.stocks.some((n) => n > 0),
          ).length,
      ),
    },
    storeOrder: { groupBy: jest.fn(async () => []) },
    storeCategory: { findMany: jest.fn(async () => []) },
    storeProductVariant: {
      findFirst: jest.fn(async ({ where }: any) =>
        where.id === 'V-PAUSED'
          ? { id: 'V-PAUSED', stock: 5, product: { id: 'P', schoolId: 'SCH-PAUSED', active: true, variants: [] } }
          : null,
      ),
    },
    student: { findMany: jest.fn(async () => [{ id: 'S1', firstName: 'Ana', fatherName: 'P', classGroupId: null, classGroup: null }]) },
    storeCartItem: { findMany: jest.fn(async () => []), create: jest.fn(async () => ({ id: 'CI1' })), update: jest.fn() },
  };
  return { prisma, settings, schools, products };
}

const logos = { getLogoUrl: jest.fn(async () => null) };
const request = (user: unknown) => ({ user }) as never;
const admin = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };
const otherAdmin = { userId: 'u-admin2', organizationId: 'org-2', role: 'ORG_ADMIN', permissions: [] as string[] };
const parent = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };
const teacher = { userId: 'u-teacher', organizationId: 'org-1', role: 'TEACHER', permissions: ['VIEW_STORE'] };
const staff = { userId: 'u-staff', organizationId: 'org-1', role: 'STAFF', permissions: ['VIEW_STORE'] };

function manage(user: unknown = admin) {
  const w = world();
  return { ...w, service: new StoreManageService(w.prisma as never, logos as never, request(user)) };
}

/** The `YYYY-MM-DD` of today plus `n` days in Panama (UTC-5, no daylight saving). */
function panamaDay(n: number): string {
  return new Date(Date.now() - 5 * 3_600_000 + n * day).toISOString().slice(0, 10);
}

describe('Store link (BR-STO-001.4)', () => {
  it('reserved links are what the school service reserves', () => {
    expect(RESERVED_SLUGS.has('manage')).toBe(true);
  });

  it.each(['ab', 'a'.repeat(41), '-tienda', 'tienda-', 'tienda_uno', 'tienda uno', 'tiénda', '', '   '])(
    '"%s" is not a valid link',
    async (slug) => {
      const { service } = manage();
      await expect(service.slugAvailability('SCH-DRAFT', slug)).resolves.toEqual({
        available: false,
        reason: 'INVALID',
      });
    },
  );

  it.each(['abc', 'a'.repeat(40), 'tienda-1', '2026'])('"%s" is valid and free', async (slug) => {
    const { service } = manage();
    await expect(service.slugAvailability('SCH-DRAFT', slug)).resolves.toEqual({ available: true });
  });

  it('trims and lowercases what is typed', async () => {
    const { service } = manage();
    await expect(service.slugAvailability('SCH-DRAFT', '  Tienda-Nueva ')).resolves.toEqual({ available: true });
    await expect(service.slugAvailability('SCH-DRAFT', ' ABIERTA ')).resolves.toEqual({
      available: false,
      reason: 'TAKEN',
    });
  });

  it('a link of another school and a reserved one are taken', async () => {
    const { service } = manage();
    await expect(service.slugAvailability('SCH-DRAFT', 'abierta')).resolves.toEqual({
      available: false,
      reason: 'TAKEN',
    });
    await expect(service.slugAvailability('SCH-DRAFT', 'otra')).resolves.toEqual({ available: false, reason: 'TAKEN' });
    await expect(service.slugAvailability('SCH-DRAFT', 'manage')).resolves.toEqual({
      available: false,
      reason: 'TAKEN',
    });
  });

  it("the school's own current link is available", async () => {
    const { service } = manage();
    await expect(service.slugAvailability('SCH-DRAFT', 'borrador')).resolves.toEqual({ available: true });
  });

  it('saving a link changes the school, normalized', async () => {
    const { service, schools } = manage();
    const saved = await service.updateSettings('SCH-DRAFT', { slug: ' Tienda-Anexo ' });
    expect(saved.slug).toBe('tienda-anexo');
    expect(schools.find((s) => s.id === 'SCH-DRAFT')?.slug).toBe('tienda-anexo');
  });

  it('a taken or reserved link answers 409 and an invalid one 400, leaving the link unchanged', async () => {
    const { service, schools } = manage();
    await expect(service.updateSettings('SCH-DRAFT', { slug: 'abierta' })).rejects.toThrow(
      new ConflictException('Ese enlace ya está en uso.'),
    );
    await expect(service.updateSettings('SCH-DRAFT', { slug: 'manage' })).rejects.toThrow(
      new ConflictException('Ese enlace ya está en uso.'),
    );
    await expect(service.updateSettings('SCH-DRAFT', { slug: 'x' })).rejects.toThrow(
      new BadRequestException('Enlace no válido.'),
    );
    expect(schools.find((s) => s.id === 'SCH-DRAFT')?.slug).toBe('borrador');
  });

  it('keeping its own link is fine', async () => {
    const { service } = manage();
    await expect(service.updateSettings('SCH-DRAFT', { slug: 'borrador' })).resolves.toMatchObject({
      slug: 'borrador',
    });
  });
});

describe('Store settings (FR-STO-001.5 / .7)', () => {
  it('switching on creates the row with the default name, with and without a short name', async () => {
    const { service, settings } = manage();
    await service.setEnabled('SCH-OFF', true);
    expect(settings['SCH-OFF']).toMatchObject({ status: 'DRAFT', name: 'Colegio Apagado' });
    const second = manage();
    second.schools.find((s) => s.id === 'SCH-OFF')!.shortName = 'CA';
    await second.service.setEnabled('SCH-OFF', true);
    expect(second.settings['SCH-OFF'].name).toBe('Tienda CA');
  });

  it('saves the name, description and pickup, and a blank text clears it', async () => {
    const { service, settings } = manage();
    const saved = await service.updateSettings('SCH-OPEN', {
      name: '  Tienda del Colegio ',
      description: 'Uniformes',
      pickupLocation: 'Kiosco del patio',
      pickupHours: '7:00 a 12:00',
    });
    expect(saved).toMatchObject({
      name: 'Tienda del Colegio',
      description: 'Uniformes',
      pickupLocation: 'Kiosco del patio',
      pickupHours: '7:00 a 12:00',
    });
    await service.updateSettings('SCH-OPEN', { description: '   ' });
    expect(settings['SCH-OPEN'].description).toBeNull();
  });

  it('turns card payments off and on (STO-001-S16 BR .14)', async () => {
    const { service, settings } = manage();
    await service.updateSettings('SCH-OPEN', { cardEnabled: false });
    expect(settings['SCH-OPEN'].cardEnabled).toBe(false);
    await service.updateSettings('SCH-OPEN', { cardEnabled: true });
    expect(settings['SCH-OPEN'].cardEnabled).toBe(true);
  });

  it('turns the family account on and off (STO-001-S09), off by default', async () => {
    const { service, settings } = manage();
    await expect(service.getSettings('SCH-OPEN')).resolves.toMatchObject({ chargeToAccountEnabled: false });
    await service.updateSettings('SCH-OPEN', { chargeToAccountEnabled: true });
    expect(settings['SCH-OPEN'].chargeToAccountEnabled).toBe(true);
    await service.updateSettings('SCH-OPEN', { chargeToAccountEnabled: false });
    expect(settings['SCH-OPEN'].chargeToAccountEnabled).toBe(false);
  });

  it('refuses an empty name with 400 and a store that is off with 409', async () => {
    const { service } = manage();
    await expect(service.updateSettings('SCH-OPEN', { name: '  ' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateSettings('SCH-OFF', { name: 'X' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('reads the settings with the default pickup and card on', async () => {
    const { service } = manage();
    await expect(service.getSettings('SCH-DRAFT')).resolves.toMatchObject({
      status: 'DRAFT',
      pickupEnabled: true,
      cardEnabled: true,
      slug: 'borrador',
    });
  });
});

describe('Opening a store (BR-STO-001.5)', () => {
  it('opens a draft with a link and a visible product, and records when', async () => {
    const { service, settings } = manage();
    await expect(service.changeStatus('SCH-DRAFT', { status: 'OPEN' })).resolves.toMatchObject({ status: 'OPEN' });
    expect(settings['SCH-DRAFT'].status).toBe('OPEN');
    expect(settings['SCH-DRAFT'].openedAt).toBeInstanceOf(Date);
  });

  it('lists each missing item alone and together', async () => {
    const link = manage();
    link.products.push({ id: 'P-BARE', schoolId: 'SCH-BARE', active: true, category: null, stocks: [1] });
    await expect(link.service.changeStatus('SCH-BARE', { status: 'OPEN' })).rejects.toThrow(
      new ConflictException('Para abrir la tienda falta: un enlace para la tienda'),
    );

    const product = manage();
    product.schools.find((s) => s.id === 'SCH-DRAFT')!.slug = 'borrador';
    product.products.length = 0;
    await expect(product.service.changeStatus('SCH-DRAFT', { status: 'OPEN' })).rejects.toThrow(
      new ConflictException('Para abrir la tienda falta: un producto visible con inventario'),
    );

    const both = manage();
    await expect(both.service.changeStatus('SCH-BARE', { status: 'OPEN' })).rejects.toThrow(
      new ConflictException(
        'Para abrir la tienda falta: un enlace para la tienda y un producto visible con inventario',
      ),
    );
    expect(both.settings['SCH-BARE'].status).toBe('DRAFT');
  });

  it('reports delivery and payment when switched off (they always hold in this slice)', async () => {
    const { service, settings } = manage();
    settings['SCH-DRAFT'].pickupEnabled = false;
    settings['SCH-DRAFT'].cardEnabled = false;
    await expect(service.getSettings('SCH-DRAFT')).resolves.toMatchObject({
      missing: ['una forma de entrega', 'una forma de pago'],
    });
  });

  it('counts the family account as a payment method when card is off (STO-001-S09 BR .5)', async () => {
    const { service, settings } = manage();
    settings['SCH-DRAFT'].cardEnabled = false;
    settings['SCH-DRAFT'].chargeToAccountEnabled = true;
    await expect(service.getSettings('SCH-DRAFT')).resolves.toMatchObject({ missing: [], chargeToAccountEnabled: true });
  });

  it.each([
    ['inactive', { active: false, category: null, stocks: [5] }],
    ['in an inactive category', { active: true, category: { active: false }, stocks: [5] }],
    ['without stock in any variant', { active: true, category: null, stocks: [0, 0] }],
  ])('a product %s does not count', async (_name, product) => {
    const { service, products } = manage();
    products.length = 0;
    products.push({ id: 'P', schoolId: 'SCH-DRAFT', ...product });
    await expect(service.getSettings('SCH-DRAFT')).resolves.toMatchObject({
      missing: ['un producto visible con inventario'],
    });
  });

  it('a product in an active category counts', async () => {
    const { service, products } = manage();
    products.length = 0;
    products.push({ id: 'P', schoolId: 'SCH-DRAFT', active: true, category: { active: true }, stocks: [2] });
    await expect(service.getSettings('SCH-DRAFT')).resolves.toMatchObject({ missing: [] });
  });
});

describe('Pausing and resuming (FR-STO-001.6, BR-STO-001.1)', () => {
  it('pauses with a message and a return day, stored as local midnight of that day', async () => {
    const { service, settings } = manage();
    const date = panamaDay(14);
    const out = await service.changeStatus('SCH-OPEN', {
      status: 'PAUSED',
      pauseMessage: ' Volvemos después de vacaciones ',
      reopensAt: date,
    });
    expect(out.status).toBe('PAUSED');
    expect(settings['SCH-OPEN'].pauseMessage).toBe('Volvemos después de vacaciones');
    // Panama is UTC-5: local midnight is 05:00 UTC.
    expect(settings['SCH-OPEN'].reopensAt?.toISOString()).toBe(`${date}T05:00:00.000Z`);
  });

  it('pauses with no return day', async () => {
    const { service, settings } = manage();
    await service.changeStatus('SCH-OPEN', { status: 'PAUSED', pauseMessage: 'Volvemos pronto' });
    expect(settings['SCH-OPEN']).toMatchObject({ status: 'PAUSED', reopensAt: null });
  });

  it('answers 400 without a message, with a message over 280 characters, or with a day that is not after today', async () => {
    const { service, settings } = manage();
    await expect(service.changeStatus('SCH-OPEN', { status: 'PAUSED' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.changeStatus('SCH-OPEN', { status: 'PAUSED', pauseMessage: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.changeStatus('SCH-OPEN', { status: 'PAUSED', pauseMessage: 'x'.repeat(281) }),
    ).rejects.toBeInstanceOf(BadRequestException);
    for (const reopensAt of [panamaDay(0), panamaDay(-3)]) {
      await expect(
        service.changeStatus('SCH-OPEN', { status: 'PAUSED', pauseMessage: 'Hola', reopensAt }),
      ).rejects.toThrow(new BadRequestException('La fecha de regreso debe ser posterior a hoy.'));
    }
    await expect(
      service.changeStatus('SCH-OPEN', { status: 'PAUSED', pauseMessage: 'Hola', reopensAt: panamaDay(1) }),
    ).resolves.toMatchObject({ status: 'PAUSED' });
    expect(settings['SCH-OPEN'].status).toBe('PAUSED');
  });

  it('resumes a paused store, clearing the message and the date', async () => {
    const { service, settings } = manage();
    await expect(service.changeStatus('SCH-FUTURE', { status: 'OPEN' })).resolves.toMatchObject({ status: 'OPEN' });
    expect(settings['SCH-FUTURE']).toMatchObject({ status: 'OPEN', pauseMessage: null, reopensAt: null });
  });

  it.each([
    ['SCH-OPEN', 'DRAFT'],
    ['SCH-OPEN', 'OFF'],
    ['SCH-OPEN', 'OPEN'],
    ['SCH-FUTURE', 'PAUSED'],
    ['SCH-FUTURE', 'DRAFT'],
    ['SCH-DRAFT', 'PAUSED'],
    ['SCH-OFF', 'OPEN'],
    ['SCH-OFF', 'PAUSED'],
  ])('%s to %s answers 409 "Cambio de estado no permitido."', async (schoolId, target) => {
    const { service } = manage();
    await expect(service.changeStatus(schoolId, { status: target as Status, pauseMessage: 'Hola' })).rejects.toThrow(
      new ConflictException(apiError('store.transitionDenied')),
    );
  });
});

describe('A pause that ended reopens by itself (BR-STO-001.6)', () => {
  const now = new Date('2027-01-08T12:00:00Z');

  it('effectiveStoreStatus reads OPEN once the return date has come', () => {
    const paused = (reopensAt: Date | null) => ({ status: 'PAUSED' as const, reopensAt });
    expect(effectiveStoreStatus(paused(new Date('2027-01-08T05:00:00Z')), now)).toBe('OPEN');
    expect(effectiveStoreStatus(paused(new Date('2027-01-09T05:00:00Z')), now)).toBe('PAUSED');
    expect(effectiveStoreStatus(paused(null), now)).toBe('PAUSED');
    expect(effectiveStoreStatus({ status: 'DRAFT', reopensAt: new Date('2020-01-01') }, now)).toBe('DRAFT');
    expect(effectiveStoreStatus(null, now)).toBe('OFF');
  });

  it('Tiendas lists it as open and one still paused as paused with its date', async () => {
    const { service, settings } = manage();
    const rows = await service.listSchools();
    expect(rows.find((r) => r.schoolId === 'SCH-PAUSED')).toMatchObject({ status: 'OPEN', reopensAt: null });
    expect(rows.find((r) => r.schoolId === 'SCH-FUTURE')).toMatchObject({
      status: 'PAUSED',
      reopensAt: settings['SCH-FUTURE'].reopensAt,
    });
  });

  it('the cart accepts it, the by-link lookup says open, and the directory still lists it', async () => {
    const w = world();
    const shop = new StoreService(w.prisma as never, request(parent));
    await expect(shop.addToCart({ variantId: 'V-PAUSED', quantity: 1, studentId: 'S1' } as never)).resolves.toEqual({ id: 'CI1' });
    const pub = new StorePublicService(w.prisma as never, logos as never, request(parent));
    await expect(pub.schoolBySlug('pausa')).resolves.toMatchObject({
      store: { status: 'OPEN', pauseMessage: null, reopensAt: null },
    });
    await expect(pub.schoolBySlug('futura')).resolves.toMatchObject({
      store: { status: 'PAUSED', pauseMessage: 'Vacaciones' },
    });
  });

  it('the next write stores it OPEN and clears the message and date', async () => {
    const { service, settings } = manage();
    await service.updateSettings('SCH-PAUSED', { name: 'Nueva' });
    expect(settings['SCH-PAUSED']).toMatchObject({
      status: 'OPEN',
      pauseMessage: null,
      reopensAt: null,
      name: 'Nueva',
    });
  });

  it('it can be paused again straight away', async () => {
    const { service, settings } = manage();
    await service.changeStatus('SCH-PAUSED', { status: 'PAUSED', pauseMessage: 'Otra vez' });
    expect(settings['SCH-PAUSED']).toMatchObject({ status: 'PAUSED', pauseMessage: 'Otra vez', reopensAt: null });
  });
});

describe('Storefront data on the by-link lookup (FR-STO-001.7 / .20)', () => {
  it('carries the name, pickup and the pause message', async () => {
    const w = world();
    w.settings['SCH-OPEN'] = row('SCH-OPEN', 'OPEN', {
      name: 'Tienda del Colegio',
      pickupLocation: 'Kiosco',
      pickupHours: '7:00 a 12:00',
    });
    const pub = new StorePublicService(w.prisma as never, logos as never, request(parent));
    await expect(pub.schoolBySlug('abierta')).resolves.toMatchObject({
      store: { status: 'OPEN', name: 'Tienda del Colegio', pickupLocation: 'Kiosco', pickupHours: '7:00 a 12:00' },
    });
  });

  it('a paused store can still be read but not bought from', async () => {
    const w = world();
    const shop = new StoreService(w.prisma as never, request(parent));
    await expect(shop.addToCart({ variantId: 'V-PAUSED', quantity: 1, studentId: 'S1' } as never)).resolves.toBeDefined();
    w.settings['SCH-PAUSED'].reopensAt = new Date(Date.now() + day);
    await expect(shop.addToCart({ variantId: 'V-PAUSED', quantity: 1 } as never)).rejects.toThrow(
      new ConflictException(apiError('store.paused')),
    );
  });
});

describe('Who may manage a store, and across organizations (FR-STO-001.7)', () => {
  const handlers: (keyof StoreManageController)[] = ['settings', 'updateSettings', 'slugAvailability', 'changeStatus'];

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

  it.each(handlers)('%s is refused to a teacher, a staff member and a guardian', (h) => {
    expect(allowed(h, teacher)).toBe(false);
    expect(allowed(h, staff)).toBe(false);
    expect(allowed(h, parent)).toBe(false);
  });
  it.each(handlers)('%s is allowed to an admin', (h) => expect(allowed(h, admin)).toBe(true));

  it('an admin of another organization gets 403 on settings, status and the link check', async () => {
    const { service, settings } = manage(otherAdmin);
    await expect(service.getSettings('SCH-OPEN')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.updateSettings('SCH-OPEN', { name: 'X' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.slugAvailability('SCH-OPEN', 'libre')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.changeStatus('SCH-OPEN', { status: 'PAUSED', pauseMessage: 'Hola' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(settings['SCH-OPEN'].status).toBe('OPEN');
  });
});
