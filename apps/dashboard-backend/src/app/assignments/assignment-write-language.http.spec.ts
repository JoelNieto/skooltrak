jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./assignments.service', () => ({ AssignmentsService: class {} }));
jest.mock('./assignment-mentions', () => ({ AssignmentMentionsService: class {} }));

import { ApiExceptionFilter, AuthModule, Perm } from '@/auth';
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
import { SchoolsController } from '../schools/schools.controller';
import { SchoolsService } from '../schools/schools.service';
import { AssignmentAccessService } from './assignment-access.service';
import { AssignmentMentionsService } from './assignment-mentions';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';

/** LOC-001-S16: refusals of writing an assignment and of a school's settings, in Spanish and English. */

const USERS: Record<string, { role: string; organizationId: string | null }> = {
  'u-admin': { role: 'ORG_ADMIN', organizationId: 'org-1' },
  'u-other': { role: 'TEACHER', organizationId: 'org-1' },
  'u-nobody': { role: 'ORG_ADMIN', organizationId: null },
};

const authPrisma = {
  user: {
    findUnique: async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      organizationId: USERS[where.id].organizationId,
      language: null,
      banned: false,
      banExpires: null,
      role: {
        name: USERS[where.id].role,
        permissions: Object.values(Perm).map((descriptiveId) => ({ descriptiveId })),
      },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

const course = { id: 'C1', organizationId: 'org-1', schoolId: 's-1', teacherId: 'T1' };
const prisma = {
  course: { findUnique: async () => course },
  teacher: {
    findFirst: async () => ({ id: 'T2' }),
    count: async ({ where }: { where: { id: string } }) => (where.id === 'T1' ? 1 : 0),
  },
  classGroup: { count: async () => 0 },
  assignment: { findUnique: async () => ({ id: 'a-1', courseId: 'C1', schoolId: 's-1' }) },
  school: { findFirst: async () => null },
};

describe('refusals of assignments and schools in the reader’s language (LOC-001-S16)', () => {
  let app: INestApplication;
  let baseUrl: string;

  const call = async (path: string, language: string | undefined, user: string, method: string, body: object) => {
    const response = await fetch(`${baseUrl}/v1/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: user }, 'test-secret')}`,
        'content-type': 'application/json',
        ...(language && { 'accept-language': language }),
      },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [AssignmentsController, SchoolsController],
      providers: [
        AssignmentAccessService,
        SchoolsService,
        { provide: AssignmentsService, useValue: {} },
        { provide: AssignmentMentionsService, useValue: {} },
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
      'writing in a colleague’s course',
      ['assignments', 'u-other', 'POST', { courseId: 'C1' }],
      403,
      'Solo puedes gestionar las asignaciones de tus propios cursos',
      'You can only manage the assignments of your own courses',
    ],
    [
      'moving an assignment to another course',
      ['assignments', 'u-admin', 'PATCH', { id: 'a-1', courseId: 'C2' }],
      400,
      'No se puede mover una asignación a otro curso o escuela',
      'An assignment can’t be moved to another course or school',
    ],
    [
      'a teacher of another organization',
      ['assignments', 'u-admin', 'POST', { courseId: 'C1', teacherId: 'T9' }],
      400,
      'El docente no pertenece a la organización del curso',
      'The teacher isn’t part of the course’s organization',
    ],
    [
      'a group of another school',
      ['assignments', 'u-admin', 'POST', { courseId: 'C1', groupDates: [{ classGroupId: 'g-9' }] }],
      400,
      'El grupo no pertenece a la escuela del curso',
      'The group isn’t part of the course’s school',
    ],
    [
      'an unknown time zone',
      ['schools', 'u-admin', 'POST', { name: 'A', timezone: 'Mars/Base' }],
      400,
      'Zona horaria inválida',
      'That time zone isn’t valid',
    ],
    [
      'a logo without an organization',
      ['schools/logo-upload-url', 'u-nobody', 'POST', { schoolId: 's-1', mimeType: 'image/png' }],
      403,
      'Se requiere una organización activa',
      'An active organization is required',
    ],
    [
      'a logo of an unknown school',
      ['schools/logo-upload-url', 'u-admin', 'POST', { schoolId: 's-9', mimeType: 'image/png' }],
      403,
      'Escuela no encontrada',
      'School not found',
    ],
  ] as const)('@FR-LOC-001.9 refuses %s', async (_name, [path, user, method, body], status, es, en) => {
    for (const [language, message] of [
      [undefined, es],
      ['es', es],
      ['en', en],
    ] as const) {
      expect(await call(path, language, user, method, body)).toMatchObject({
        status,
        body: { statusCode: status, message },
      });
    }
  });
});
