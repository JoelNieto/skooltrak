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
import { AssignmentAccessService } from '../assignments/assignment-access.service';
import { PrismaService } from '../prisma.service';
import { AssignmentSubmissionsController } from './assignment-submissions.controller';
import { AssignmentSubmissionsService } from './assignment-submissions.service';

jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: async () => 'https://files.example/signed' }));

const USERS: Record<string, { role: string; organizationId: string }> = {
  'u-student': { role: 'STUDENT', organizationId: 'org-1' },
  'u-guardian': { role: 'PARENT', organizationId: 'org-1' },
  'u-teacher': { role: 'TEACHER', organizationId: 'org-1' },
  'u-other-teacher': { role: 'TEACHER', organizationId: 'org-1' },
  'u-admin': { role: 'ORG_ADMIN', organizationId: 'org-1' },
  'u-outside-admin': { role: 'ORG_ADMIN', organizationId: 'org-2' },
  'u-outside-teacher': { role: 'TEACHER', organizationId: 'org-2' },
};
const TEACHERS: Record<string, string> = { 'u-teacher': 't-1', 'u-other-teacher': 't-2', 'u-outside-teacher': 't-3' };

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
        permissions: [{ descriptiveId: 'VIEW_ASSIGNMENTS' }],
      },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

/** Applies a Prisma `select` to a whole row, so that the response holds only what was asked for. */
type Select = { [key: string]: boolean | { select: Select } };
function pick(row: Record<string, unknown>, select?: Select): Record<string, unknown> {
  if (!select) return row;
  return Object.fromEntries(
    Object.entries(select).map(([key, value]) => {
      const field = row[key];
      if (typeof value !== 'object') return [key, field];
      return [
        key,
        Array.isArray(field)
          ? field.map((item) => pick(item, value.select))
          : pick(field as Record<string, unknown>, value.select),
      ];
    }),
  );
}

const student = {
  id: 'st-1',
  firstName: 'Ana',
  fatherName: 'Ruiz',
  motherName: 'Soto',
  documentId: 'private',
  gender: 'FEMENINO',
  accommodations: 'private',
  householdId: 'h-1',
};
const file = {
  id: 'f-1',
  name: 'a.pdf',
  mimeType: 'application/pdf',
  size: 10,
  storageKey: 'private',
  ownerId: 'u-student',
  assignmentSubmissions: [{ assignment: { courseId: 'c-1' } }],
};
const looseFile = { ...file, id: 'f-loose', assignmentSubmissions: [] };
const submission = {
  id: 'sub-1',
  assignmentId: 'a-1',
  studentId: 'st-1',
  fileId: 'f-1',
  submittedAt: '2026-11-16T14:00:00.000Z',
  reviewedAt: null,
  file,
  student,
};

type Args = { where: { id?: string; organizationId?: string; userId?: string }; select?: Select };
const prisma = {
  assignment: {
    findFirst: async ({ where }: { where: { id: string; course: { organizationId: string } } }) =>
      where.id === 'a-1' && where.course.organizationId === 'org-1' ? { courseId: 'c-1' } : null,
  },
  course: {
    findUnique: async () => ({ id: 'c-1', organizationId: 'org-1', schoolId: 's-1', teacherId: 't-1' }),
  },
  teacher: {
    findFirst: async ({ where }: Args) => (TEACHERS[where.userId ?? ''] ? { id: TEACHERS[where.userId ?? ''] } : null),
  },
  student: {
    findMany: async ({ select }: Args) => [pick(student, select)],
    findFirst: async () => ({ id: 'st-1' }),
  },
  assignmentSubmission: {
    findMany: async ({ select }: Args) => [pick(submission, select)],
    findUnique: async ({ select }: Args) => pick(submission, select),
  },
  file: {
    findFirst: async ({ where, select }: Args) => {
      const found = [file, looseFile].find((f) => f.id === where.id);
      return found && where.organizationId === 'org-1' ? pick(found, select) : null;
    },
  },
};

describe('who reads the work handed in to a course', () => {
  let app: INestApplication;
  let baseUrl: string;

  const call = async (userId: string, path: string) => {
    const response = await fetch(`${baseUrl}/v1/assignment-submissions/${path}`, {
      headers: { authorization: `Bearer ${jwt.sign({ userId }, 'test-secret')}` },
    });
    return { status: response.status, body: await response.json() };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const config = {
      CLOUDFLARE_R2_ENDPOINT: 'https://r2.example',
      CLOUDFLARE_R2_ACCESS_KEY_ID: 'key',
      CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'secret',
      CLOUDFLARE_R2_BUCKET: 'bucket',
    };
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true, load: [() => config] }),
        AuthModule,
      ],
      controllers: [AssignmentSubmissionsController],
      providers: [
        AssignmentAccessService,
        AssignmentSubmissionsService,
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

  const fileKeys = ['id', 'mimeType', 'name', 'size'];
  const submissionKeys = ['file', 'id', 'reviewedAt', 'submittedAt'];
  const studentKeys = ['fatherName', 'firstName', 'id', 'motherName'];
  const keys = (value: object) => Object.keys(value).sort();

  describe.each(['students-for-assignment/a-1', 'by-assignment/a-1'])('%s', (path) => {
    it.each(['u-student', 'u-guardian', 'u-other-teacher'])('refuses %s', async (userId) => {
      expect(await call(userId, path)).toMatchObject({
        status: 403,
        body: { message: 'Solo docentes y administradores pueden ver todas las entregas' },
      });
    });

    it.each(['u-outside-admin', 'u-outside-teacher'])('answers 404 to %s', async (userId) => {
      expect(await call(userId, path)).toMatchObject({ status: 404 });
    });
  });

  it.each(['u-teacher', 'u-admin'])('lists the roster with only what the screen shows for %s', async (userId) => {
    const { status, body } = await call(userId, 'students-for-assignment/a-1');

    expect(status).toBe(200);
    expect(body).toHaveLength(1);
    expect(keys(body[0])).toEqual(['assignmentSubmissions', ...studentKeys]);
    expect(keys(body[0].assignmentSubmissions[0])).toEqual(submissionKeys);
    expect(keys(body[0].assignmentSubmissions[0].file)).toEqual(fileKeys);
  });

  it.each(['u-teacher', 'u-admin'])('lists the submissions with only those fields for %s', async (userId) => {
    const { status, body } = await call(userId, 'by-assignment/a-1');

    expect(status).toBe(200);
    expect(keys(body[0])).toEqual(['file', 'id', 'reviewedAt', 'student', 'submittedAt']);
    expect(keys(body[0].student)).toEqual(studentKeys);
    expect(keys(body[0].file)).toEqual(fileKeys);
  });

  it('gives a student their own submission with only those fields', async () => {
    const { status, body } = await call('u-student', 'mine?assignmentId=a-1');

    expect(status).toBe(200);
    expect(keys(body)).toEqual(submissionKeys);
    expect(keys(body.file)).toEqual(fileKeys);
  });

  it.each(['u-student', 'u-teacher', 'u-admin'])('signs a handed-in file for %s', async (userId) => {
    expect(await call(userId, 'download-url/f-1')).toEqual({
      status: 200,
      body: { downloadUrl: 'https://files.example/signed' },
    });
  });

  it.each(['u-guardian', 'u-other-teacher'])('refuses a handed-in file to %s', async (userId) => {
    expect(await call(userId, 'download-url/f-1')).toMatchObject({ status: 403 });
  });

  it.each(['u-teacher', 'u-admin'])('refuses %s a file that was not handed in', async (userId) => {
    expect(await call(userId, 'download-url/f-loose')).toMatchObject({ status: 403 });
  });

  it.each(['u-outside-admin', 'u-outside-teacher'])('answers 404 for a file to %s', async (userId) => {
    expect(await call(userId, 'download-url/f-1')).toMatchObject({ status: 404 });
  });
});
