import { AuthModule } from '@/auth';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService as AuthPrismaService } from '../../../../../libs/auth/src/lib/prisma.service';
import { PrismaService } from '../prisma.service';
import { ParentsSelfController } from './parents-self.controller';
import { ParentsService } from './parents.service';

jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/** Every profile field, as the parent may send it. */
const PROFILE = {
  firstName: 'Ana',
  middleName: 'María',
  fatherName: 'Castillo',
  motherName: 'Pérez',
  documentId: '8-888-888',
  phone: '6000-0000',
  email: 'ana@example.com',
  relationship: 'Madre',
  occupation: 'Ingeniera',
  workPhone: '200-0000',
  address: 'Calle 1',
};

/** Keys that are not part of the profile. */
const OTHER_KEYS = {
  students: { connect: [{ id: 'st-other' }] },
  studentIds: ['st-other'],
  user: { update: { roleId: 'r-1' } },
  organization: { connect: { id: 'org-2' } },
  household: { connect: { id: 'h-2' } },
  organizationId: 'org-2',
  householdId: 'h-2',
  userId: 'u-other',
  role: 'ORG_ADMIN',
  createdAt: '2000-01-01T00:00:00.000Z',
};

const authPrisma = {
  user: {
    findUnique: async () => ({
      id: 'u-parent',
      organizationId: 'org-1',
      banned: false,
      banExpires: null,
      role: { name: 'PARENT', permissions: [] },
    }),
  },
};

const findFirstOrThrow = jest.fn(async () => ({ id: 'p-1' }));
const update = jest.fn(async (_args: { where: unknown; data: Record<string, unknown> }) => ({ id: 'p-1' }));

describe('PATCH /v1/parents/me as a parent', () => {
  let app: INestApplication;
  let baseUrl: string;

  const patch = (body: unknown) =>
    fetch(`${baseUrl}/v1/parents/me`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${jwt.sign({ userId: 'u-parent' }, 'test-secret')}`,
      },
      body: JSON.stringify(body),
    });

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule],
      controllers: [ParentsSelfController],
      providers: [ParentsService, { provide: PrismaService, useValue: { parent: { findFirstOrThrow, update } } }],
    })
      .overrideProvider(AuthPrismaService)
      .useValue(authPrisma)
      .compile();
    app = moduleRef.createNestApplication();
    // As in `main.ts`.
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    findFirstOrThrow.mockClear();
    update.mockClear();
  });

  it("saves every profile field, and only the profile's own fields", async () => {
    const response = await patch({ id: 'p-1', ...PROFILE, ...OTHER_KEYS });

    expect(response.status).toBe(200);
    expect(findFirstOrThrow).toHaveBeenCalledWith({ where: { id: 'p-1', userId: 'u-parent' } });
    expect(update.mock.calls[0][0].where).toEqual({ id: 'p-1' });
    expect(update.mock.calls[0][0].data).toEqual(PROFILE);
  });

  it.each([
    ['an object', { set: 'x' }],
    ['a list', ['x']],
  ])('answers 400 and writes nothing when a field holds %s', async (_label, value) => {
    const response = await patch({ id: 'p-1', firstName: value });

    expect(response.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['an object', { not: '' }],
  ])('answers 400 and looks nothing up when the profile id is %s', async (_label, id) => {
    const response = await patch({ id, firstName: 'Ana' });

    expect(response.status).toBe(400);
    expect(findFirstOrThrow).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});
