jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../students/students.service', () => ({ StudentsService: class {} }));
// The DTOs pull in @/shared, whose barrel loads Angular's ESM build.
jest.mock('@/shared', () => ({ TransformDateToNoon: () => () => undefined, personName: () => '', preview: () => '' }));
jest.mock('../notifications/parent-notifications', () => ({
  notifyAttendance: jest.fn(),
  notifyInBackground: jest.fn(),
}));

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
import { CLOCK } from '../home/home-time';
import { TeacherHomeController } from '../home/teacher-home.controller';
import { TeacherHomeService } from '../home/teacher-home.service';
import { PrismaService } from '../prisma.service';
import { StudentsService } from '../students/students.service';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';

/** LOC-001-S15: every refusal of attendance and of the teacher's home, in Spanish and English with one status. */

const USERS: Record<string, { role: string; organizationId: string | null }> = {
  'u-teacher': { role: 'TEACHER', organizationId: 'org-1' },
  'u-other': { role: 'TEACHER', organizationId: 'org-1' },
  'u-admin': { role: 'ORG_ADMIN', organizationId: 'org-1' },
  'u-nobody': { role: 'TEACHER', organizationId: null },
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
        permissions: [Perm.VIEW_ATTENDANCE, Perm.MANAGE_ATTENDANCE, Perm.VIEW_COURSES].map((descriptiveId) => ({
          descriptiveId,
        })),
      },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const world = { enrolled: 1, existing: false };

const prisma: Row = {
  organization: authPrisma.organization,
  course: {
    findUnique: async ({ where }: Row) =>
      where.id === 'C1' ? { organizationId: 'org-1', teacher: { userId: 'u-teacher' } } : null,
  },
  classGroup: { findFirst: async ({ where }: Row) => (where.id === 'G1' ? { id: 'G1' } : null) },
  school: {
    findFirst: async ({ where }: Row) =>
      where.id === 's-1' ? { id: 's-1', currentYear: 2026, timezone: 'America/Panama' } : null,
  },
  student: { count: async () => world.enrolled, findUnique: async () => null },
  teacher: {
    findUnique: async ({ where }: Row) => (where.userId === 'u-teacher' ? { id: 'T1' } : null),
    findFirst: async ({ where }: Row) => (where.userId === 'u-teacher' ? { id: 'T1', firstName: 'Tom' } : null),
  },
  attendanceSession: {
    findUnique: async ({ where }: Row) => {
      if (where.courseId_classGroupId_date) return world.existing ? { id: 'S1' } : null;
      if (where.id === 'S1') return { courseId: 'C1' };
      // A session that lost its course.
      return where.id === 'S0' ? { courseId: '' } : null;
    },
  },
  attendanceRecord: { findUnique: async () => null, findMany: async () => [] },
};

describe('attendance and the teacher’s home in the reader’s language (LOC-001-S15)', () => {
  let app: INestApplication;
  let baseUrl: string;

  type Init = { user?: string; method?: string; body?: object };
  const call = async (path: string, language: string | undefined, init: Init) => {
    const response = await fetch(`${baseUrl}/v1/${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: init.user ?? 'u-teacher' }, 'test-secret')}`,
        'content-type': 'application/json',
        ...(language && { 'accept-language': language }),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [AttendanceController, TeacherHomeController],
      providers: [
        AttendanceService,
        TeacherHomeService,
        { provide: StudentsService, useValue: {} },
        { provide: CLOCK, useValue: { now: () => new Date('2026-11-20T12:00:00.000Z') } },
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

  beforeEach(() => Object.assign(world, { enrolled: 1, existing: false }));

  type Refusal = [name: string, setup: () => void, path: string, init: Init, status: number, es: string, en: string];

  const none = () => undefined;
  const send = (method: string, body: object, user?: string): Init => ({ method, body, user });
  const session = (over: object = {}, user?: string) =>
    send(
      'POST',
      {
        courseId: 'C1',
        classGroupId: 'G1',
        date: '2026-11-20',
        records: [{ studentId: 'st-1', status: 'PRESENT' }],
        ...over,
      },
      user,
    );

  const COURSE_DENIED = [
    'No tienes acceso a la asistencia de este curso',
    'You don’t have access to this course’s attendance',
  ] as const;
  const STUDENT_DENIED = [
    'No puedes ver la asistencia de este estudiante',
    'You can’t view this student’s attendance',
  ] as const;
  const NO_SESSION = ['Asistencia no encontrada', 'Attendance not found'] as const;
  const NO_RECORD = ['Registro de asistencia no encontrado', 'Attendance record not found'] as const;
  const NO_PROFILE = [
    'No tienes un perfil de docente en esta organización',
    'You don’t have a teacher profile in this organization',
  ] as const;

  const home = ['today', 'summary', 'week', 'attention'].flatMap((section): Refusal[] => [
    [
      `${section} without an organization`,
      none,
      `home/teacher/${section}?schoolId=s-1`,
      { user: 'u-nobody' },
      403,
      'Se requiere una organización activa',
      'An active organization is required',
    ],
    [
      `${section} without a school`,
      none,
      `home/teacher/${section}`,
      {},
      400,
      'Falta indicar la escuela',
      'A school is required',
    ],
    [
      `${section} of another school`,
      none,
      `home/teacher/${section}?schoolId=s-9`,
      {},
      403,
      'La escuela no pertenece a tu organización',
      "The school doesn't belong to your organization",
    ],
    [
      `${section} without a teacher profile`,
      none,
      `home/teacher/${section}?schoolId=s-1`,
      { user: 'u-other' },
      403,
      ...NO_PROFILE,
    ],
  ]);

  const refusals: Refusal[] = [
    ['another teacher’s sessions', none, 'attendance/sessions?courseId=C1', { user: 'u-other' }, 403, ...COURSE_DENIED],
    [
      'another teacher’s count',
      none,
      'attendance/sessions/count?courseId=C1',
      { user: 'u-other' },
      403,
      ...COURSE_DENIED,
    ],
    ['another teacher’s session', none, 'attendance/sessions/S1', { user: 'u-other' }, 403, ...COURSE_DENIED],
    [
      'another teacher’s students',
      none,
      'attendance/students?courseId=C1&classGroupId=G1',
      { user: 'u-other' },
      403,
      ...COURSE_DENIED,
    ],
    ['another teacher’s new session', none, 'attendance/sessions', session({}, 'u-other'), 403, ...COURSE_DENIED],
    [
      'another teacher’s delete',
      none,
      'attendance/sessions/S1',
      { method: 'DELETE', user: 'u-other' },
      403,
      ...COURSE_DENIED,
    ],
    [
      'a group of another organization',
      none,
      'attendance/sessions',
      session({ classGroupId: 'G9' }),
      403,
      ...COURSE_DENIED,
    ],
    [
      'a session without a course',
      none,
      'attendance/sessions/S0',
      {},
      400,
      'Falta indicar el curso',
      'A course is required',
    ],
    ['another student’s records', none, 'attendance/records/by-student/st-9', {}, 403, ...STUDENT_DENIED],
    ['another student’s stats', none, 'attendance/stats/by-student/st-9', {}, 403, ...STUDENT_DENIED],
    [
      'students outside the course',
      () => (world.enrolled = 0),
      'attendance/sessions',
      session(),
      400,
      'Hay estudiantes que no pertenecen a este curso y grupo',
      'Some students aren’t in this course and group',
    ],
    [
      'a session by someone without a teacher profile',
      none,
      'attendance/sessions',
      session({}, 'u-admin'),
      400,
      ...NO_PROFILE,
    ],
    [
      'a session taken twice',
      () => (world.existing = true),
      'attendance/sessions',
      session(),
      400,
      'Ya se tomó la asistencia de este curso y grupo en esa fecha',
      'Attendance for this course and group was already taken on that date',
    ],
    ['an unknown session', none, 'attendance/sessions/S9', {}, 404, ...NO_SESSION],
    ['deleting an unknown session', none, 'attendance/sessions/S9', { method: 'DELETE' }, 404, ...NO_SESSION],
    ['an unknown record', none, 'attendance/records', send('PATCH', { id: 'R9' }), 404, ...NO_RECORD],
    ['unknown records', none, 'attendance/records/batch', send('PATCH', { inputs: [{ id: 'R9' }] }), 404, ...NO_RECORD],
    [
      'records that are not a list',
      none,
      'attendance/sessions',
      session({ records: 'x' }),
      400,
      'El campo «records» no es válido.',
      "The field “records” isn't valid.",
    ],
    ...home,
  ];

  it.each(refusals)('@FR-LOC-001.9 refuses %s', async (_name, setup, path, init, status, es, en) => {
    for (const [language, message] of [
      [undefined, es],
      ['es', es],
      ['en', en],
    ] as const) {
      Object.assign(world, { enrolled: 1, existing: false });
      setup();
      expect(await call(path, language, init)).toMatchObject({ status, body: { statusCode: status, message } });
    }
  });
});
