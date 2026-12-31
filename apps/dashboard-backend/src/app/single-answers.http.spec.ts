import { AllowAnonymous, ApiExceptionFilter, AuthModule } from '@/auth';
import { Body, Controller, INestApplication, Post } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService as AuthPrismaService } from '../../../../libs/auth/src/lib/prisma.service';
import { DirectService } from './communication/direct.service';
import { InboxService } from './communication/inbox.service';
import { noMentions } from './communication/test-mentions';
import { StudentsService } from './students/students.service';
import { TeachersService } from './teachers/teachers.service';

/**
 * Refusals that have one answer for every case: the same status and the same whole body, in each
 * language, as the client receives them.
 */
jest.mock('../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./prisma.service', () => ({ PrismaService: class {} }));

type Account = { id: string; organizationId: string | null; role: { name: string } | null; teacher: object | null; student: object | null };
const account = (
  organizationId: string | null,
  role: string | null,
  teacher: object | null = null,
  student: object | null = null,
): Account => ({
  id: 'u-x',
  organizationId,
  role: role ? { name: role } : null,
  teacher,
  student,
});
const ACCOUNTS: Record<string, Account> = {
  'other-organization@x.test': account('org-2', 'STAFF'),
  'no-organization@x.test': account(null, null),
  'other-role@x.test': account('org-1', 'TEACHER'),
  'teacher@x.test': account('org-1', 'TEACHER', { id: 'T1' }),
  'teacher-elsewhere@x.test': account('org-2', 'TEACHER', { id: 'T2' }),
  'teacher-no-organization@x.test': account(null, null, { id: 'T3' }),
  'student@x.test': account('org-1', 'STUDENT', null, { id: 'ST1' }),
  'student-elsewhere@x.test': account('org-2', 'STUDENT', null, { id: 'ST2' }),
  'student-no-organization@x.test': account(null, null, null, { id: 'ST3' }),
};

/** Another request takes the email between the lookup and the write. */
const taken = async () => {
  throw Object.assign(new Error('Unique constraint failed on the fields: (`email`)'), { code: 'P2002' });
};
const user = {
  findUnique: async ({ where }: { where: { email: string } }) => ACCOUNTS[where.email] ?? null,
  create: taken,
};
const role = { findFirstOrThrow: async () => ({ id: 'role-1', name: 'TEACHER', permissions: [] }) };
const prisma = {
  user,
  role,
  school: {
    findUnique: async () => ({ organizationId: 'org-1' }),
    findFirst: async () => ({ id: 'S1' }),
    count: async () => 1,
  },
  organization: { findUnique: async () => ({ name: 'Org 1' }) },
  $transaction: async (run: (tx: unknown) => unknown) => run({ user }),
};

const admin = { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1', permissions: [] } as never;
/** A teacher with one student in reach (st-1); st-9 is outside it and st-other is another organization's. */
const staff = { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1' } as never;
const STUDENTS = [
  { id: 'st-1', organizationId: 'org-1', reached: true },
  { id: 'st-9', organizationId: 'org-1', reached: false },
  { id: 'st-other', organizationId: 'org-2', reached: false },
];
const directPrisma = {
  teacher: { findFirst: async () => ({ id: 'T1' }) },
  student: {
    findFirst: async ({ where }: { where: { AND: [{ id: string; organizationId: string }, { OR?: unknown }] } }) => {
      const [{ id, organizationId }, reach] = where.AND;
      const found = STUDENTS.find(
        (s) => s.id === id && s.organizationId === organizationId && (!reach.OR || s.reached),
      );
      // Only `u-linked` is a guardian of the students.
      return found ? { parents: [] } : null;
    },
  },
};

/** Enough of the database to reach the account checks of a new student and of a new student login. */
const studentPrisma = {
  ...prisma,
  household: { findFirst: async () => ({ id: 'H1' }) },
  classGroup: { findFirst: async () => ({ id: 'G1' }), findUnique: async () => null },
  student: {
    findUnique: async () => ({ organizationId: 'org-1' }),
    findUniqueOrThrow: async () => ({ id: 'st-1', userId: null, organizationId: 'org-1', classGroupId: null }),
  },
};
const students = () => new StudentsService(studentPrisma as never, {} as never, { user: admin } as never);

@Controller('probe')
class ProbeController {
  @Post('invite')
  @AllowAnonymous()
  invite(@Body() body: { email: string }) {
    const service = new InboxService(prisma as never, noMentions, {} as never);
    return service.inviteStaff(admin, 'S1', { firstName: 'Marta', lastName: 'Ruiz', email: body.email });
  }

  @Post('teacher')
  @AllowAnonymous()
  teacher(@Body() body: { email: string }) {
    const service = new TeachersService(prisma as never, { user: admin } as never);
    return service.create({
      email: body.email,
      organizationId: 'org-1',
      firstName: 'Marta',
      fatherName: 'Ruiz',
    } as never);
  }

  @Post('student')
  @AllowAnonymous()
  student(@Body() body: { email: string }) {
    return students().create({
      email: body.email,
      firstName: 'Ana',
      fatherName: 'Ruiz',
      documentId: '8-1-1',
      birthDate: '2015-05-01',
      gender: 'FEMALE',
      schoolId: 'S1',
      classGroupId: 'G1',
      householdId: 'H1',
      emergencyContacts: [{ name: 'Rosa', relationship: 'Tía', phone: '6000-0102' }],
    } as never);
  }

  @Post('attach')
  @AllowAnonymous()
  attach(@Body() body: { email: string }) {
    return students().attachUser('st-1', body);
  }

  @Post('direct')
  @AllowAnonymous()
  direct(@Body() body: { studentId: string; parentUserId: string }) {
    return new DirectService(directPrisma as never, noMentions).start(staff, body);
  }
}

describe('One answer for every case', () => {
  let app: INestApplication;
  let baseUrl: string;

  async function call(path: string, language: string, body: unknown) {
    const response = await fetch(`${baseUrl}/probe/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'accept-language': language },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule],
      controllers: [ProbeController],
      providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
    })
      .overrideProvider(AuthPrismaService)
      .useValue({ verification: { findFirst: async () => null } })
      .compile();
    app = moduleRef.createNestApplication();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  const EMAIL_TEXT = {
    es: 'No se puede usar este correo. Revisa que esté bien escrito o usa otro.',
    en: 'This email can’t be used. Check the spelling or use another one.',
  };

  describe.each(['es', 'en'] as const)('in %s', (language) => {
    const refused = { status: 409, body: { message: EMAIL_TEXT[language], error: 'Conflict', statusCode: 409 } };

    it.each([
      'other-organization@x.test',
      'no-organization@x.test',
      'other-role@x.test',
      'teacher@x.test',
      'teacher-elsewhere@x.test',
      'new@x.test',
    ])('refuses to invite office staff with %s', async (email) => {
      expect(await call('invite', language, { email })).toEqual(refused);
    });

    it.each([
      'other-organization@x.test',
      'teacher@x.test',
      'teacher-elsewhere@x.test',
      'teacher-no-organization@x.test',
      'new@x.test',
    ])('refuses to create a teacher with %s', async (email) => {
      expect(await call('teacher', language, { email })).toEqual(refused);
    });

    it.each([
      'other-organization@x.test',
      'teacher-elsewhere@x.test',
      'student@x.test',
      'student-elsewhere@x.test',
      'student-no-organization@x.test',
      'new@x.test',
    ])('refuses to create a student with %s', async (email) => {
      expect(await call('student', language, { email })).toEqual(refused);
    });

    it.each([
      'other-organization@x.test',
      'no-organization@x.test',
      'other-role@x.test',
      'student@x.test',
      'student-elsewhere@x.test',
      'new@x.test',
    ])('refuses a student login with %s', async (email) => {
      expect(await call('attach', language, { email })).toEqual(refused);
    });

    const notFound = {
      status: 404,
      body: {
        message: language === 'es' ? 'Estudiante no encontrado' : 'Student not found',
        error: 'Not Found',
        statusCode: 404,
      },
    };

    it.each([
      ['st-none', 'u-linked'],
      ['st-other', 'u-linked'],
      ['st-9', 'u-linked'],
      ['st-9', 'u-unlinked'],
    ])('does not find student %s (%s)', async (studentId, parentUserId) => {
      expect(await call('direct', language, { studentId, parentUserId })).toEqual(notFound);
    });

    it('says the guardian is not linked only for a student in reach', async () => {
      const message =
        language === 'es'
          ? 'El acudiente no está vinculado a ese estudiante'
          : 'The guardian isn’t linked to that student';
      expect(await call('direct', language, { studentId: 'st-1', parentUserId: 'u-unlinked' })).toEqual({
        status: 400,
        body: { message, error: 'Bad Request', statusCode: 400 },
      });
    });
  });
});
