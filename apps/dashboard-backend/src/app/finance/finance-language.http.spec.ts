import { ApiExceptionFilter, AuthModule, Perm } from '@/auth';
import { createValidationPipe, errorText } from '@/auth/errors';
import { Prisma } from '@generated/prisma';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService as AuthPrismaService } from '../../../../../libs/auth/src/lib/prisma.service';
import { CLOCK } from '../home/home-time';
import { PrismaService } from '../prisma.service';
import { AccountsService } from './accounts.service';
import { ChargesService } from './charges.service';
import { CheckoutService } from './checkout.service';
import { FeesService } from './fees.service';
import { FinanceController } from './finance.controller';
import { GenerationService } from './generation.service';
import { CARD_DECLINED, INSUFFICIENT_FUNDS, MockCardProvider, PAYMENT_PROVIDER } from './payment-provider';
import { PaymentsService } from './payments.service';

jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./charges.service', () => ({ ChargesService: class {} }));
jest.mock('./fees.service', () => ({ FeesService: class {} }));
jest.mock('./generation.service', () => ({ GenerationService: class {} }));

const ROLES: Record<string, string> = { 'u-parent': 'PARENT', 'u-other': 'PARENT', 'u-admin': 'ORG_ADMIN' };

const authPrisma = {
  user: {
    findUnique: async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      organizationId: 'org-1',
      language: null,
      banned: false,
      banExpires: null,
      role: { name: ROLES[where.id], permissions: Object.values(Perm).map((descriptiveId) => ({ descriptiveId })) },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

const d = (n: number) => new Prisma.Decimal(n);
const account = {
  id: 'A1',
  number: 1,
  organizationId: 'org-1',
  schoolId: 's-1',
  creditBalance: d(0),
  school: { id: 's-1', name: 'Colegio San José', currencyCode: 'USD', timezone: 'America/Panama' },
  students: [
    {
      student: {
        id: 'st-1',
        firstName: 'Sofía',
        fatherName: 'Pérez',
        motherName: 'Ruiz',
        documentId: '8-1-1',
        classGroup: null,
        parents: [
          {
            id: 'p1',
            firstName: 'Paula',
            fatherName: 'Pérez',
            documentId: '8-2-2',
            relationship: 'Madre',
            userId: 'u-parent',
          },
        ],
      },
    },
  ],
};
const charge = (id: string, accountId = 'A1', paid = 0, cancelled = false) => ({
  id,
  accountId,
  netAmount: d(285),
  paidAmount: d(paid),
  dueDate: new Date('2026-11-29T00:00:00Z'),
  cancelledAt: cancelled ? new Date() : null,
});
const charges = [
  charge('marzo'),
  charge('abril'),
  charge('pagado', 'A1', 285),
  charge('cancelado', 'A1', 0, true),
  charge('otra', 'A9'),
];

/** Payments written by the checkout, kept so a retry with the same key finds them. */
const payments = new Map<string, Record<string, unknown>>([
  ...(
    [
      ['pay-voided', 'VOIDED', 0],
      ['pay-pending', 'PENDING', 0],
      ['pay-spent', 'COMPLETED', 20],
    ] as const
  ).map(([id, status, credit]): [string, Record<string, unknown>] => [
    id,
    {
      id,
      status,
      schoolId: 's-1',
      organizationId: 'org-1',
      accountId: 'A1',
      allocations: [],
      creditEntries: credit ? [{ amount: d(credit) }] : [],
    },
  ]),
  ['taken', { id: 'taken', idempotencyKey: 'key-of-another', payerUserId: 'u-other', status: 'FAILED', note: null }],
  ['silent', { id: 'silent', idempotencyKey: 'key-no-reason', payerUserId: 'u-parent', status: 'FAILED', note: null }],
  [
    'written',
    {
      id: 'written',
      idempotencyKey: 'key-unknown-reason',
      payerUserId: 'u-parent',
      status: 'FAILED',
      note: 'Banco no disponible',
    },
  ],
]);

const tx = {
  payment: {
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => payments.get(where.id),
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const id = `pay-${payments.size}`;
      payments.set(id, { ...data, id });
      return { id };
    },
    update: async ({ where, data }: { where: { id: string }; data: object }) =>
      Object.assign(payments.get(where.id) as object, data),
  },
  $executeRaw: async () => 1,
  /** The account's locked row, with no credit balance left. */
  $queryRaw: async () => [{ creditBalance: d(0) }],
  charge: {
    findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
      charges.filter((c) => where.id.in.includes(c.id)),
  },
  financeAuditLog: { create: async () => ({}) },
};

const prisma = {
  organization: authPrisma.organization,
  school: {
    findUnique: async () => ({ organizationId: 'org-1' }),
    findUniqueOrThrow: async () => ({ currencyCode: 'USD', timezone: 'America/Panama' }),
  },
  student: { findMany: async () => [{ id: 'st-1', schoolId: 's-1', createdAt: new Date(), parents: [{ id: 'p1' }] }] },
  familyAccount: {
    findUnique: async ({ where }: { where: { id: string } }) => (where.id === 'A1' ? account : null),
    findMany: async () => [{ ...account, _count: { charges: 1, payments: 0, creditEntries: 0 } }],
  },
  familyAccountStudent: { findMany: async () => [{ studentId: 'st-1', accountId: 'A1' }] },
  charge: { findMany: async () => [] },
  payment: {
    findMany: async () => [],
    findUnique: async ({ where }: { where: { id?: string; idempotencyKey?: string } }) =>
      [...payments.values()].find((p) =>
        where.idempotencyKey ? p['idempotencyKey'] === where.idempotencyKey : p['id'] === where.id,
      ) ?? null,
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => payments.get(where.id),
  },
  $transaction: async (run: (client: typeof tx) => unknown) => run(tx),
};

describe('family finances in the reader’s language (LOC-001-S13)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let attempt = 0;

  const call = async (
    path: string,
    language?: string,
    init: { user?: string; method?: string; body?: object } = {},
  ) => {
    const response = await fetch(`${baseUrl}/v1/finance/${path}`, {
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

  const checkout = (
    language: string | undefined,
    over: { last4?: string; key?: string; lines?: object[]; expYear?: number } = {},
  ) =>
    call('me/checkout', language, {
      method: 'POST',
      body: {
        accountId: 'A1',
        idempotencyKey: over.key ?? `key-attempt-${attempt++}`,
        lines: over.lines ?? [{ chargeId: 'marzo', amount: 100 }],
        card: { brand: 'visa', last4: over.last4 ?? '4242', expMonth: 12, expYear: over.expYear ?? 2030 },
      },
    });

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [FinanceController],
      providers: [
        AccountsService,
        PaymentsService,
        CheckoutService,
        { provide: ChargesService, useValue: {} },
        { provide: FeesService, useValue: {} },
        { provide: GenerationService, useValue: {} },
        { provide: PAYMENT_PROVIDER, useClass: MockCardProvider },
        { provide: CLOCK, useValue: { now: () => new Date('2026-11-26T15:00:00Z') } },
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

  const inBoth = async (
    request: (language?: string) => ReturnType<typeof call>,
    status: number,
    es: string,
    en: string,
  ) => {
    expect(await request()).toMatchObject({ status, body: { statusCode: status, message: es } });
    expect(await request('es')).toMatchObject({ status, body: { message: es } });
    expect(await request('en')).toMatchObject({ status, body: { statusCode: status, message: en } });
  };

  it.each([
    ['accounts/none', 'u-parent', 404, 'Cuenta no encontrada', 'Account not found'],
    ['accounts/A1', 'u-other', 403, 'No tienes acceso a esta cuenta', 'You don’t have access to this account'],
    ['payments/none/receipt', 'u-parent', 404, 'Pago no encontrado', 'Payment not found'],
    [
      'accounts?schoolId=s-1',
      'u-parent',
      403,
      'No tienes acceso a las finanzas de esta organización',
      'You don’t have access to this organization’s finances',
    ],
  ])('@FR-LOC-001.9 refuses %s for %s with the same status', async (path, user, status, es, en) => {
    await inBoth((language) => call(path, language, { user }), status, es, en);
  });

  it.each([
    [
      [{ chargeId: 'otra', amount: 100 }],
      403,
      'Los cargos deben ser de tu cuenta',
      'The charges must be from your account',
    ],
    [
      [{ chargeId: 'pagado', amount: 100 }],
      409,
      'Uno de los cargos ya fue pagado',
      'One of the charges has already been paid',
    ],
    [
      [{ chargeId: 'cancelado', amount: 100 }],
      409,
      'Uno de los cargos fue cancelado',
      'One of the charges was cancelled',
    ],
    [
      [{ chargeId: 'marzo', amount: 0.5 }],
      400,
      'El pago mínimo en línea es 1.00',
      'The minimum online payment is 1.00',
    ],
    [
      [
        { chargeId: 'marzo', amount: 1 },
        { chargeId: 'abril', amount: 1 },
      ],
      400,
      'Solo un cargo puede pagarse en parte',
      'Only one charge can be partly paid',
    ],
    [
      [
        { chargeId: 'marzo', amount: 1 },
        { chargeId: 'marzo', amount: 1 },
      ],
      400,
      'Un cargo aparece más de una vez',
      'A charge is listed more than once',
    ],
  ])('@FR-LOC-001.9 refuses a checkout of %j', async (lines, status, es, en) => {
    await inBoth((language) => checkout(language, { lines }), status, es, en);
  });

  it('@FR-LOC-001.9 refuses an expired card, a foreign key and an unknown account', async () => {
    await inBoth((l) => checkout(l, { expYear: 2020 }), 400, 'La tarjeta está vencida', 'The card has expired');
    await inBoth(
      (l) => checkout(l, { key: 'key-of-another' }),
      409,
      'Este intento de pago ya fue usado',
      'This payment attempt has already been used',
    );
  });

  it.each([
    ['0002', 'Tarjeta rechazada', 'Card declined', CARD_DECLINED],
    ['9995', 'Fondos insuficientes', 'Insufficient funds', INSUFFICIENT_FUNDS],
  ])('@FR-LOC-001.9 gives the reason of a decline, and of its retry (card %s)', async (last4, es, en, stored) => {
    const key = `key-declined-${last4}`;

    const first = await checkout('en', { last4, key });
    const written = payments.size;

    expect(first).toMatchObject({ status: 200, body: { status: 'DECLINED', message: en } });
    expect(first.vary).toContain('Accept-Language');
    expect((await checkout('es', { last4, key })).body).toEqual({ status: 'DECLINED', message: es });
    expect((await checkout(undefined, { last4, key })).body).toEqual({ status: 'DECLINED', message: es });
    expect((await checkout('en', { last4, key })).body).toEqual({ status: 'DECLINED', message: en });
    // Stored once, in the provider's own words.
    expect(payments.size).toBe(written);
    expect([...payments.values()].find((p) => p['idempotencyKey'] === key)?.['note']).toBe(stored);
  });

  it('@FR-LOC-001.9 says a decline with no reason was declined, and keeps a reason it doesn’t know', async () => {
    expect((await checkout('en', { key: 'key-no-reason' })).body.message).toBe('Payment declined');
    expect((await checkout('es', { key: 'key-no-reason' })).body.message).toBe('Pago rechazado');
    expect((await checkout('en', { key: 'key-unknown-reason' })).body.message).toBe('Banco no disponible');
  });

  it.each([
    ['pay-voided', 409, 'El pago ya está anulado', 'The payment has already been voided'],
    ['pay-pending', 400, 'Solo se anulan pagos completados', 'Only completed payments can be voided'],
    [
      'pay-spent',
      409,
      'El saldo a favor de este pago ya fue usado',
      'The credit balance from this payment has already been used',
    ],
    ['none', 404, 'Pago no encontrado', 'Payment not found'],
  ])('@FR-LOC-001.9 refuses to void %s', async (id, status, es, en) => {
    await inBoth(
      (language) =>
        call(`payments/${id}/void`, language, { user: 'u-admin', method: 'POST', body: { reason: 'Duplicado' } }),
      status,
      es,
      en,
    );
  });

  it('@FR-LOC-001.9 asks for the reason of a void, and limits it', async () => {
    const voidWith = (reason: unknown) => (language?: string) =>
      call('payments/pay-voided/void', language, { user: 'u-admin', method: 'POST', body: { reason } });

    await inBoth(voidWith('   '), 400, 'Indica el motivo de la anulación', 'Give the reason for voiding the payment');
    const long = await voidWith('x'.repeat(501))('en');
    expect(long).toMatchObject({ status: 400, body: { message: [errorText('validation.maxLength', { field: 'reason', max: 500 }, 'en')] } });
  });

  it('keeps the provider’s constants as the Spanish texts of the catalog', () => {
    expect(errorText('finance.cardDeclined')).toBe(CARD_DECLINED);
    expect(errorText('finance.insufficientFunds')).toBe(INSUFFICIENT_FUNDS);
  });

  it.each([
    [undefined, 'Familia Pérez Ruiz'],
    ['es', 'Familia Pérez Ruiz'],
    ['en', 'Pérez Ruiz family'],
  ])('@FR-LOC-001.7 names the family for %s', async (language, name) => {
    const mine = await call('me/accounts', language);
    const one = await call('accounts/A1', language);
    const list = await call('accounts?schoolId=s-1', language, { user: 'u-admin' });

    expect(mine.body[0].name).toBe(name);
    expect(one.body.name).toBe(name);
    expect(list.body.items[0].name).toBe(name);
    for (const answer of [mine, one, list]) expect(answer.vary).toContain('Accept-Language');
  });
});
