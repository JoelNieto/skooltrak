jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../schools/schools.service', () => ({ SchoolsService: class {} }));
jest.mock('../finance/store-charges.service', () => ({ StoreChargesService: class {} }));
jest.mock('./store-product-photo-storage', () => ({ StoreProductPhotoStorage: class {} }));

import { ApiExceptionFilter, AuthModule, Perm } from '@/auth';
import { createValidationPipe } from '@/auth/errors';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService as AuthPrismaService } from '../../../../../libs/auth/src/lib/prisma.service';
import { StoreChargesService } from '../finance/store-charges.service';
import { PrismaService } from '../prisma.service';
import { SchoolsService } from '../schools/schools.service';
import { StorePublicController } from './store-public.controller';
import { StorePublicService } from './store-public.service';
import { StoreController } from './store.controller';
import { StoreService } from './store.service';

/** LOC-001-S14: every refusal a buyer can get from the store, in Spanish and in English, with the same status. */

const ROLES: Record<string, string> = {
  'u-outsider': 'PARENT',
  'u-parent': 'PARENT',
  'u-teacher': 'TEACHER',
  'u-student': 'STUDENT',
};

const authPrisma = {
  user: {
    findUnique: async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      organizationId: where.id === 'u-outsider' ? null : 'org-1',
      language: null,
      banned: false,
      banExpires: null,
      role: {
        name: ROLES[where.id],
        permissions: [{ descriptiveId: Perm.VIEW_STORE }],
      },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const PAST = new Date('2020-01-01T00:00:00Z');

function newWorld() {
  const product: Row = {
    id: 'P1',
    schoolId: 's-1',
    name: 'Polo',
    price: 10,
    active: true,
    category: null,
    fulfillment: 'PICKUP',
    eventAt: null,
    imageUrl: null,
    variants: [],
  };
  const line: Row = {
    id: 'L1',
    variantId: 'V1',
    quantity: 1,
    studentId: 'st-1',
    variant: { id: 'V1', productId: 'P1', label: 'M', stock: 5, product },
  };
  return {
    product,
    line,
    lines: [line] as Row[],
    variant: line['variant'] as Row,
    productInOrg: true,
    settings: {
      status: 'OPEN',
      cardEnabled: true,
      chargeToAccountEnabled: false,
      pickupEnabled: true,
      classroomDeliveryEnabled: false,
    } as Row,
    children: [{ id: 'st-1', firstName: 'Ana', fatherName: 'Pérez', classGroupId: null, classGroup: null }] as Row[],
    accounts: new Map<string, string>(),
    order: {
      id: 'O1',
      schoolId: 's-1',
      userId: 'u-parent',
      status: 'PENDING',
      paymentStatus: 'PENDING',
      paymentMethod: 'CARD',
      deliveryMethod: 'PICKUP',
      items: [],
    } as Row,
    allocations: [] as Row[],
  };
}

let world = newWorld();

const prisma: Row = {
  organization: authPrisma.organization,
  school: {
    count: async ({ where }: Row) => (where.id === 's-1' ? 1 : 0),
    findFirst: async ({ where }: Row) => (where.id === 's-1' ? { storeSettings: world.settings } : null),
  },
  storeManager: { count: async () => 0 },
  storeProduct: {
    findFirst: async () => (world.productInOrg ? world.product : null),
  },
  storeProductVariant: {
    findFirst: async ({ where }: Row) => (where.id === 'V1' ? world.variant : null),
    updateMany: async () => ({ count: 1 }),
  },
  storeCartItem: {
    findMany: async () => world.lines,
    findFirst: async ({ where }: Row) => world.lines.find((l) => l['id'] === where.id) ?? null,
  },
  student: { findMany: async () => world.children },
  storeOrder: {
    findMany: async ({ where }: Row) => (where.id.in.includes('O1') ? [world.order] : []),
    findFirst: async ({ where }: Row) => (where.id === 'O1' ? world.order : null),
    updateMany: async () => ({ count: 1 }),
  },
  charge: {
    findUnique: async () => ({ id: 'C1' }),
    findUniqueOrThrow: async () => ({ cancelledAt: null, allocations: world.allocations }),
  },
  $queryRaw: async () => [],
  $transaction: async (run: (tx: Row) => unknown) => run(prisma),
};

describe('the store’s refusals in the reader’s language (LOC-001-S14)', () => {
  let app: INestApplication;
  let baseUrl: string;

  const call = async (
    path: string,
    language?: string,
    init: { user?: string; method?: string; body?: object } = {},
  ) => {
    const response = await fetch(`${baseUrl}/v1/store/${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: init.user ?? 'u-parent' }, 'test-secret')}`,
        'content-type': 'application/json',
        ...(language && { 'accept-language': language }),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    return { status: response.status, vary: response.headers.get('vary'), body: await response.json() };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [StoreController, StorePublicController],
      providers: [
        StoreService,
        StorePublicService,
        { provide: SchoolsService, useValue: {} },
        { provide: StoreChargesService, useValue: { accountsOf: async () => world.accounts } },
        { provide: PrismaService, useValue: prisma },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
      ],
    })
      .overrideProvider(AuthPrismaService)
      .useValue(authPrisma)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    world = newWorld();
  });

  type Refusal = [
    name: string,
    setup: () => void,
    path: string,
    init: { user?: string; method?: string; body?: object },
    status: number,
    es: string,
    en: string,
  ];

  const post = (body: object, user?: string) => ({ method: 'POST', body, user });
  const add = (over: object = {}, user?: string) =>
    post({ variantId: 'V1', quantity: 1, studentId: 'st-1', ...over }, user);
  const update = (over: object = {}) => ({ method: 'PATCH', body: { cartItemId: 'L1', quantity: 2, ...over } });
  const checkout = (over: object = {}, user?: string) =>
    post(
      { schoolId: 's-1', paymentMethod: 'CARD', deliveries: [{ studentId: 'st-1', method: 'PICKUP' }], ...over },
      user,
    );
  const pay = (ids = ['O1']) => post({ orderIds: ids });
  const none = () => undefined;
  const digital = () => Object.assign(world.product, { fulfillment: 'DIGITAL', eventAt: PAST });
  const forMe = () => Object.assign(world.line, { studentId: null });
  const familyOn = () => Object.assign(world.settings, { chargeToAccountEnabled: true });

  const refusals: Refusal[] = [
    [
      'a store that is off',
      () => (world.settings['status'] = 'OFF'),
      'cart?schoolId=s-1',
      {},
      404,
      'Tienda no disponible.',
      "The store isn't available.",
    ],
    [
      'an unknown link',
      none,
      'public/schools/by-slug/gone',
      {},
      404,
      'Tienda no disponible.',
      "The store isn't available.",
    ],
    [
      'the catalog of a store that is off',
      () => (world.settings['status'] = 'OFF'),
      'public/products?schoolId=s-1',
      {},
      404,
      'Tienda no disponible.',
      "The store isn't available.",
    ],
    [
      'a paused store',
      () => (world.settings['status'] = 'PAUSED'),
      'cart/items',
      add(),
      409,
      'La tienda está en pausa.',
      'The store is paused.',
    ],
    [
      'another school',
      none,
      'checkout/options?schoolId=s-9',
      {},
      403,
      'Escuela no encontrada o sin acceso.',
      "School not found, or you don't have access.",
    ],
    [
      'another school’s reopen notice',
      none,
      'schools/s-9/reopen-subscription',
      { method: 'POST' },
      404,
      'Escuela no encontrada o sin acceso.',
      "School not found, or you don't have access.",
    ],
    [
      'a notice for a store that isn’t paused',
      none,
      'schools/s-1/reopen-subscription',
      { method: 'POST' },
      409,
      'La tienda no está en pausa.',
      "The store isn't paused.",
    ],
    [
      'a user with no organization',
      none,
      'public/schools',
      { user: 'u-outsider' },
      403,
      'Organización requerida.',
      'An organization is required.',
    ],
    [
      'a student',
      none,
      'cart/items',
      add({}, 'u-student'),
      403,
      'Los estudiantes no pueden comprar en la tienda.',
      "Students can't buy in the store.",
    ],
    [
      'someone else’s order',
      () => (world.order['userId'] = 'u-teacher'),
      'orders/O1',
      {},
      403,
      'No eres encargado de esta tienda.',
      "You're not a manager of this store.",
    ],
    [
      'a child who isn’t theirs',
      none,
      'cart/items',
      add({ studentId: 'st-9' }),
      400,
      'Ese estudiante no está vinculado a tu cuenta en esta escuela.',
      "That student isn't linked to your account at this school.",
    ],
    [
      'a checkout for a child no longer theirs',
      () => (world.children = []),
      'checkout',
      checkout(),
      400,
      'Ese estudiante no está vinculado a tu cuenta en esta escuela.',
      "That student isn't linked to your account at this school.",
    ],
    [
      'an unknown size',
      none,
      'cart/items',
      add({ variantId: 'V9' }),
      404,
      'Variante no encontrada.',
      'Size not found.',
    ],
    [
      'a hidden product',
      () => (world.product['active'] = false),
      'cart/items',
      add(),
      409,
      'Producto no disponible.',
      "The product isn't available.",
    ],
    [
      'a hidden product in the cart',
      () => (world.product['active'] = false),
      'cart/items',
      update(),
      409,
      'Producto no disponible.',
      "The product isn't available.",
    ],
    [
      'a product that is gone',
      () => (world.productInOrg = false),
      'cart/items',
      update(),
      404,
      'Producto no encontrado.',
      'Product not found.',
    ],
    [
      'an unknown cart line',
      none,
      'cart/items',
      update({ cartItemId: 'L9' }),
      404,
      'Ítem no encontrado.',
      'Item not found.',
    ],
    [
      'removing an unknown line',
      none,
      'cart/items/L9',
      { method: 'DELETE' },
      404,
      'Ítem no encontrado.',
      'Item not found.',
    ],
    [
      'adding more than there is',
      none,
      'cart/items',
      add({ quantity: 9 }),
      409,
      'Stock insuficiente para: Polo (M)',
      'Not enough stock for: Polo (M)',
    ],
    [
      'raising a line past the stock',
      none,
      'cart/items',
      update({ quantity: 9 }),
      409,
      'Stock insuficiente para: Polo (M)',
      'Not enough stock for: Polo (M)',
    ],
    [
      'a checkout past the stock',
      () => (world.variant['stock'] = 0),
      'checkout',
      checkout(),
      409,
      'Stock insuficiente para: Polo (M)',
      'Not enough stock for: Polo (M)',
    ],
    [
      'an empty cart',
      () => (world.lines = []),
      'checkout',
      checkout(),
      403,
      'El carrito está vacío.',
      'Your cart is empty.',
    ],
    [
      'a note that is too long',
      none,
      'checkout',
      checkout({ notes: 'x'.repeat(301) }),
      400,
      'La nota admite hasta 300 caracteres.',
      'The note can be up to 300 characters.',
    ],
    [
      'a delivery for nobody in the cart',
      none,
      'checkout',
      checkout({ deliveries: [{ studentId: 'st-9', method: 'PICKUP' }] }),
      400,
      'La entrega no corresponde a ningún pedido del carrito.',
      "The delivery choice doesn't match any order in your cart.",
    ],
    [
      'no delivery chosen',
      none,
      'checkout',
      checkout({ deliveries: [] }),
      400,
      'Elige cómo recibir cada pedido.',
      'Choose how to receive each order.',
    ],
    [
      'a delivery the child isn’t offered',
      none,
      'checkout',
      checkout({ deliveries: [{ studentId: 'st-1', method: 'CLASSROOM' }] }),
      409,
      'No hay una forma de entrega disponible para Ana.',
      "There's no delivery option for Ana.",
    ],
    [
      'no delivery for the buyer',
      () => {
        forMe();
        world.settings['pickupEnabled'] = false;
      },
      'checkout',
      checkout({ deliveries: [] }, 'u-teacher'),
      409,
      'No hay una forma de entrega disponible para ti.',
      "There's no delivery option for you.",
    ],
    [
      'a method that isn’t offered',
      none,
      'checkout',
      checkout({ paymentMethod: 'COUNTER' }),
      409,
      'No hay un método de pago disponible para ti en esta tienda.',
      "There's no payment method for you in this store.",
    ],
    [
      'a child with no family account',
      familyOn,
      'checkout',
      checkout({ paymentMethod: 'FAMILY_ACCOUNT' }),
      409,
      'Cuenta familiar no está disponible: Ana Pérez no tiene cuenta en este colegio.',
      "Family account isn't available: Ana Pérez doesn't have an account at this school.",
    ],
    [
      'an unnamed student with no family account',
      () => {
        familyOn();
        world.children = [];
      },
      'checkout',
      checkout({ paymentMethod: 'FAMILY_ACCOUNT' }),
      409,
      'Cuenta familiar no está disponible: Un estudiante no tiene cuenta en este colegio.',
      "Family account isn't available: a student doesn't have an account at this school.",
    ],
    [
      'tickets for an event that passed',
      digital,
      'cart/items',
      add(),
      409,
      'El evento ya pasó.',
      'The event has already passed.',
    ],
    [
      'tickets paid at pickup',
      digital,
      'checkout',
      checkout({ paymentMethod: 'COUNTER' }),
      409,
      'Las entradas digitales se pagan con tarjeta o cuenta familiar.',
      'Digital tickets are paid by card or family account.',
    ],
    [
      'paying an unknown order',
      none,
      'payments/process',
      pay(['O9']),
      404,
      'Pedido no encontrado.',
      'Order not found.',
    ],
    ['an unknown order', none, 'orders/O9', {}, 404, 'Pedido no encontrado.', 'Order not found.'],
    [
      'paying someone else’s order',
      () => (world.order['userId'] = 'u-teacher'),
      'payments/process',
      pay(),
      403,
      'No autorizado.',
      'Not allowed.',
    ],
    [
      'paying a cancelled order',
      () => (world.order['status'] = 'CANCELLED'),
      'payments/process',
      pay(),
      409,
      'Este pedido no se puede pagar.',
      "This order can't be paid.",
    ],
    [
      'cancelling someone else’s order',
      () => (world.order['userId'] = 'u-teacher'),
      'orders/O1/cancel',
      { method: 'POST' },
      404,
      'Pedido no encontrado.',
      'Order not found.',
    ],
    [
      'cancelling an order being prepared',
      () => (world.order['status'] = 'PROCESSING'),
      'orders/O1/cancel',
      { method: 'POST' },
      409,
      'El pedido ya está en preparación.',
      'The order is already being prepared.',
    ],
    [
      'cancelling a delivered order',
      () => (world.order['status'] = 'DELIVERED'),
      'orders/O1/cancel',
      { method: 'POST' },
      409,
      'Cambio de estado no permitido.',
      "That status change isn't allowed.",
    ],
    [
      'cancelling a paid family charge',
      () => {
        world.order['paymentMethod'] = 'FAMILY_ACCOUNT';
        world.allocations = [{ id: 'a', amount: 1 }];
      },
      'orders/O1/cancel',
      { method: 'POST' },
      409,
      'No se puede cancelar: el cargo ya fue pagado.',
      "It can't be canceled: the charge has already been paid.",
    ],
  ];

  it.each(refusals)('@FR-LOC-001.9 refuses %s', async (_name, setup, path, init, status, es, en) => {
    for (const [language, message] of [
      [undefined, es],
      ['es', es],
      ['en', en],
    ] as const) {
      world = newWorld();
      setup();
      expect(await call(path, language, init)).toMatchObject({ status, body: { statusCode: status, message } });
    }
  });

  it.each([
    [undefined, 'Cuenta familiar no está disponible: Ana Pérez no tiene cuenta en este colegio.'],
    ['es', 'Cuenta familiar no está disponible: Ana Pérez no tiene cuenta en este colegio.'],
    ['en', "Family account isn't available: Ana Pérez doesn't have an account at this school."],
  ])('@FR-LOC-001.7 says at checkout why there is no family account (%s)', async (language, reason) => {
    familyOn();

    const answer = await call('checkout/options?schoolId=s-1', language);

    expect(answer.status).toBe(200);
    expect(answer.body.familyAccountUnavailable).toBe(reason);
    expect(answer.vary).toContain('Accept-Language');
  });
});
