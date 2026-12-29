import { ApiExceptionFilter, AuthModule } from '@/auth';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService as AuthPrismaService } from '../../../../../libs/auth/src/lib/prisma.service';
import { PrismaService } from '../prisma.service';
import { ParentCoursesService } from './parent-courses.service';
import { ParentHomeController } from './parent-home.controller';
import { ParentHomeService } from './parent-home.service';
import { StudentHomeService } from './student-home.service';

jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./parent-courses.service', () => ({ ParentCoursesService: class {} }));
jest.mock('./student-home.service', () => ({ StudentHomeService: class {} }));

const authPrisma = {
  user: {
    findUnique: async () => ({
      id: 'u-parent',
      organizationId: 'org-1',
      language: null,
      banned: false,
      banExpires: null,
      role: { name: 'PARENT', permissions: [{ descriptiveId: 'VIEW_GRADES' }] },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

/** A guardian with no guardian record, and no linked child. */
const prisma = {
  parent: { findMany: async () => [] },
  user: { findUnique: async () => null },
  student: { findFirst: async () => null },
};

describe('a guardian’s refusals in the reader’s language (LOC-001-S09)', () => {
  let app: INestApplication;
  let baseUrl: string;

  const get = async (path: string, language?: string) => {
    const response = await fetch(`${baseUrl}/v1/home/parent/${path}`, {
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: 'u-parent' }, 'test-secret')}`,
        ...(language && { 'accept-language': language }),
      },
    });
    return { status: response.status, vary: response.headers.get('vary'), body: await response.json() };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule],
      controllers: [ParentHomeController],
      providers: [
        ParentHomeService,
        { provide: ParentCoursesService, useValue: {} },
        { provide: StudentHomeService, useValue: {} },
        { provide: PrismaService, useValue: prisma },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
      ],
    })
      .overrideProvider(AuthPrismaService)
      .useValue(authPrisma)
      .compile();
    app = moduleRef.createNestApplication();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each([
    [
      'children',
      'No tienes un perfil de acudiente en esta organización',
      'You don’t have a guardian profile in this organization',
    ],
    ['child/st-other', 'No puedes ver la información de este estudiante', 'You can’t view this student’s information'],
  ])('@FR-LOC-001.9 refuses %s with the same status in both languages', async (path, es, en) => {
    expect(await get(path)).toMatchObject({ status: 403, body: { statusCode: 403, message: es } });
    expect(await get(path, 'es')).toMatchObject({ status: 403, body: { message: es } });
    expect(await get(path, 'en')).toMatchObject({ status: 403, body: { statusCode: 403, message: en } });
  });

  it('@BR-LOC-001.11 says the alerts vary by language', async () => {
    expect((await get('child/st-other', 'en')).vary).toContain('Accept-Language');
  });
});
