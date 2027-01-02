jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
// ts-jest rejects this DTO on its own; nothing here depends on its validation.
jest.mock('../files/dto/fetch-course-files.input', () => ({ FetchCourseFilesInput: class {} }));
// The barrel loads Angular's ESM build; these are the values the courses code reads from it.
jest.mock('@/shared', () => ({
  ...jest.requireActual('../../../../../libs/shared/src/lib/course-appearance'),
  ...jest.requireActual('../../../../../libs/shared/src/lib/grade-average'),
  effectiveGradeMetric: () => null,
  TransformDateToNoon: () => () => undefined,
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
import { FilesController } from '../files/files.controller';
import { FilesService } from '../files/files.service';
import { GradeBucketsController } from '../grade-buckets/grade-buckets.controller';
import { GradeBucketsService } from '../grade-buckets/grade-buckets.service';
import { GradeAccessService } from '../grades/grade-access.service';
import { CLOCK } from '../home/home-time';
import { PrismaService } from '../prisma.service';
import { CourseAccessService } from './course-access.service';
import { CourseAppearanceService } from './course-appearance.service';
import { CourseCoverStorage } from './course-cover-storage';
import { CourseHomeroomService } from './course-homeroom.service';
import { CoursePageService } from './course-page.service';
import { CourseRosterAdminService } from './course-roster-admin.service';
import { CoursesMineService } from './courses-mine.service';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';

/** LOC-001-S16: every refusal of courses, their categories and their files, in Spanish and English with one status. */

const USERS: Record<string, { role: string; organizationId: string | null }> = {
  'u-teacher': { role: 'TEACHER', organizationId: 'org-1' },
  'u-other': { role: 'TEACHER', organizationId: 'org-1' },
  'u-admin': { role: 'ORG_ADMIN', organizationId: 'org-1' },
  'u-outsider': { role: 'ORG_ADMIN', organizationId: 'org-2' },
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
        permissions: Object.values(Perm).map((descriptiveId) => ({ descriptiveId })),
      },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const world = { attempts: false };
const file = (id: string, ownerId: string, shares: object[] = []) => ({
  id,
  ownerId,
  name: 'Guide',
  sharesUsers: shares,
  sharesSchools: [],
  sharesClassGroups: [],
  sharesCourses: [],
});

const prisma: Row = {
  organization: authPrisma.organization,
  $transaction: async (all: Promise<unknown>[]) => Promise.all(all),
  school: { count: async ({ where }: Row) => (where.id === 's-1' ? 1 : 0), findFirst: async () => null },
  studyPlan: {
    findFirst: async ({ where }: Row) =>
      where.id === 'p-1' ? { id: 'p-1', name: '7', schoolId: 's-1', school: { organizationId: 'org-1' } } : null,
  },
  subject: { findFirst: async ({ where }: Row) => (where.id === 'sub-1' ? { id: 'sub-1', name: 'Art' } : null) },
  course: {
    findUnique: async ({ where }: Row) =>
      where.id === 'C1' ? { id: 'C1', organizationId: 'org-1', teacherId: 'T1', schoolId: 's-1' } : null,
    findFirst: async ({ where }: Row) =>
      where.id === 'C1' && where.organizationId === 'org-1' ? { id: 'C1', studyPlanId: 'p-1' } : null,
    findUniqueOrThrow: async () => ({ school: { id: 's-1', currentYear: 2026, timezone: 'America/Panama' } }),
    create: async () => {
      throw Object.assign(new Error('unique'), { code: 'P2002' });
    },
  },
  teacher: {
    findFirst: async ({ where }: Row) =>
      where.userId === 'u-teacher' ? { id: 'T1' } : where.userId === 'u-other' ? { id: 'T2' } : null,
  },
  student: { findFirst: async () => null, findMany: async () => [] },
  courseEnrollment: { findUnique: async () => null },
  quizAttempt: { findFirst: async () => (world.attempts ? { id: 'at-1' } : null) },
  gradeBucket: {
    findUnique: async ({ where }: Row) => (where.id === 'B1' ? { id: 'B1', courseId: 'C1' } : null),
  },
  user: { findUnique: async () => null, findFirst: async () => null },
  classGroup: { findFirst: async () => null },
  file: {
    findFirst: async ({ where }: Row) =>
      where.id === 'f-mine'
        ? file('f-mine', 'u-teacher')
        : where.id === 'f-theirs'
          ? file('f-theirs', 'u-admin')
          : where.id === 'f-view'
            ? file('f-view', 'u-admin', [{ userId: 'u-teacher', permission: 'VIEW' }])
            : null,
  },
};

describe('courses in the reader’s language (LOC-001-S16)', () => {
  let app: INestApplication;
  let baseUrl: string;

  type Init = { user?: string; method?: string; body?: object; form?: () => FormData };
  const call = async (path: string, language: string | undefined, init: Init) => {
    const response = await fetch(`${baseUrl}/v1/${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: init.user ?? 'u-teacher' }, 'test-secret')}`,
        ...(!init.form && { 'content-type': 'application/json' }),
        ...(language && { 'accept-language': language }),
      },
      body: init.form ? init.form() : init.body ? JSON.stringify(init.body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      // No storage settings, as in CI.
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [CoursesController, GradeBucketsController, FilesController],
      providers: [
        CoursesService,
        CoursesMineService,
        CourseAccessService,
        CoursePageService,
        CourseAppearanceService,
        CourseCoverStorage,
        CourseRosterAdminService,
        CourseHomeroomService,
        GradeBucketsService,
        GradeAccessService,
        FilesService,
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

  beforeEach(() => Object.assign(world, { attempts: false }));

  type Text = readonly [es: string, en: string];
  type Refusal = [name: string, path: string, init: Init, status: number, es: string, en: string];

  const send = (method: string, body: object = {}, user?: string): Init => ({ method, body, user });
  const as = (user: string): Init => ({ user });
  const upload = (bytes?: number): Init => ({
    method: 'POST',
    form: () => {
      const form = new FormData();
      if (bytes) form.append('file', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'cover.png');
      return form;
    },
  });
  const newCourse = (over: object = {}) =>
    send('POST', { studyPlanId: 'p-1', subjectId: 'sub-1', code: 'ART', ...over }, 'u-admin');

  const DENIED: Text = ['No tienes acceso a este curso', 'You don’t have access to this course'];
  const NOT_FOUND: Text = ['Curso no encontrado', 'Course not found'];
  const CUSTOMIZE: Text = [
    'Solo el docente del curso o un administrador puede personalizarlo',
    'Only the course’s teacher or an administrator can customize it',
  ];
  const COVER: Text = [
    'La portada debe ser una imagen JPEG, PNG o WebP de hasta 2 MB',
    'The cover must be a JPEG, PNG or WebP image of up to 2 MB',
  ];
  const STORAGE: Text = ['El almacenamiento de archivos no está configurado', 'File storage isn’t set up'];
  const NOT_OURS: Text = ['El curso no pertenece a tu organización', 'The course doesn’t belong to your organization'];
  const NO_ORGANIZATION: Text = ['Se requiere una organización activa', 'An active organization is required'];
  const NO_FILE: Text = ['Archivo no encontrado', 'File not found'];
  const FILE_DENIED: Text = ['No tienes acceso a este archivo', 'You don’t have access to this file'];
  const EDIT_NEEDED: Text = [
    'Necesitas permiso de edición para compartir este archivo',
    'You need edit access to share this file',
  ];
  const NOT_YOURS_TO_GRADE: Text = ['Solo puedes calificar tus propios cursos', 'You can only grade your own courses'];
  const share = (fileId: string, targetId = 'C1') => ({ fileId, targetId, targetType: 'COURSE', permission: 'VIEW' });

  const refusals: Refusal[] = [
    // The list
    ['a list without an organization', 'courses', as('u-nobody'), 403, ...DENIED],
    ['a list of another school', 'courses?schoolId=s-9', {}, 403, 'La escuela no pertenece a tu organización', "The school doesn't belong to your organization"],
    ['a course of an unknown study plan', 'courses', newCourse({ studyPlanId: 'p-9' }), 409, 'El plan de estudio seleccionado no existe', 'The chosen study plan doesn’t exist'],
    ['a course of an unknown subject', 'courses', newCourse({ subjectId: 'sub-9' }), 400, 'La asignatura seleccionada no existe', 'The chosen subject doesn’t exist'],
    ['a course of an unknown teacher', 'courses', newCourse({ teacherId: 'T9' }), 400, 'El docente seleccionado no existe', 'The chosen teacher doesn’t exist'],
    [
      'a subject already in the plan',
      'courses',
      newCourse(),
      409,
      'Ya existe un curso con la asignatura "Art" en el plan "7"',
      'There’s already a course for the subject "Art" in the plan "7"',
    ],
    ['changing another organization’s course', 'courses', send('PATCH', { id: 'C1' }, 'u-outsider'), 403, ...DENIED],
    ['deleting another organization’s course', 'courses/C1', { method: 'DELETE', user: 'u-outsider' }, 403, ...DENIED],
    // The page
    ['an unknown course', 'courses/C9', {}, 404, ...NOT_FOUND],
    ['a colleague’s course', 'courses/C1', as('u-other'), 403, ...DENIED],
    ['the participants of a colleague’s course', 'courses/C1/participants', as('u-other'), 403, ...DENIED],
    ['staff asking for a student’s work', 'courses/C1/work', {}, 403, ...DENIED],
    ['staff asking for a student’s grades', 'courses/C1/grades-summary', {}, 403, ...DENIED],
    // Color and cover
    ['customizing a colleague’s course', 'courses/C1/appearance', send('PATCH', { color: 'TEAL' }, 'u-other'), 403, ...CUSTOMIZE],
    ['customizing an unknown course', 'courses/C9/appearance', send('PATCH', { color: 'TEAL' }), 404, ...NOT_FOUND],
    ['a cover without a file', 'courses/C1/cover', upload(), 400, ...COVER],
    ['a cover over 2 MB', 'courses/C1/cover', upload(3 * 1024 * 1024), 400, ...COVER],
    ['a cover the upload stops itself', 'courses/C1/cover', upload(11 * 1024 * 1024), 413, ...COVER],
    ['a cover with no storage set up', 'courses/C1/cover', upload(8), 503, ...STORAGE],
    ['removing a colleague’s cover', 'courses/C1/cover', { method: 'DELETE', user: 'u-other' }, 403, ...CUSTOMIZE],
    // Roster
    ['another organization’s roster', 'courses/C1/roster', as('u-outsider'), 403, ...DENIED],
    ['an unknown course’s roster', 'courses/C9/roster', as('u-admin'), 404, ...NOT_FOUND],
    [
      'adding a student of another school',
      'courses/C1/roster',
      send('POST', { studentId: 'st-9' }, 'u-admin'),
      400,
      'El estudiante no pertenece a la escuela de este curso',
      'The student isn’t in this course’s school',
    ],
    [
      'removing a student who isn’t there',
      'courses/C1/roster/st-9',
      { method: 'DELETE', user: 'u-admin' },
      404,
      'El estudiante no está en este curso',
      'The student isn’t in this course',
    ],
    // Grade categories
    ['a category in a colleague’s course', 'grade-buckets', send('POST', { courseId: 'C1' }, 'u-other'), 403, ...NOT_YOURS_TO_GRADE],
    ['changing a colleague’s category', 'grade-buckets', send('PATCH', { id: 'B1' }, 'u-other'), 403, ...NOT_YOURS_TO_GRADE],
    ['deleting a colleague’s category', 'grade-buckets/B1', { method: 'DELETE', user: 'u-other' }, 403, ...NOT_YOURS_TO_GRADE],
    ['an unknown category', 'grade-buckets/B9', {}, 404, 'Ponderación no encontrada', 'Grade category not found'],
    [
      'moving a category to another course',
      'grade-buckets',
      send('PATCH', { id: 'B1', courseId: 'C2' }),
      400,
      'No se puede mover una calificación a otro curso o estudiante',
      "A grade can't be moved to another course or student",
    ],
    // The course's files
    ['files without an organization', 'files/for-course?courseId=C1', as('u-nobody'), 403, ...NO_ORGANIZATION],
    ['a file record without an organization', 'files', send('POST', {}, 'u-nobody'), 403, ...NO_ORGANIZATION],
    ['an upload address for another course', 'files/upload-url', send('POST', { courseId: 'C9', fileName: 'a', mimeType: 'a/b' }), 403, ...NOT_OURS],
    [
      'an upload with no storage set up',
      'files/upload-url',
      send('POST', { courseId: 'C1', fileName: 'a', mimeType: 'a/b' }),
      403,
      ...STORAGE,
    ],
    ['opening an unknown file', 'files/download-url', send('POST', { fileId: 'f-none' }), 403, ...NO_FILE],
    ['opening a file not shared', 'files/download-url', send('POST', { fileId: 'f-theirs' }), 403, ...FILE_DENIED],
    ['sharing a file one can only view', 'files/share', send('POST', share('f-view')), 403, ...EDIT_NEEDED],
    ['sharing with another course', 'files/share', send('POST', share('f-mine', 'C9')), 403, ...NOT_OURS],
    [
      'sharing with an unknown user',
      'files/share',
      send('POST', { ...share('f-mine', 'u-9'), targetType: 'USER' }),
      403,
      'No se encontró ese usuario en tu organización',
      'That user wasn’t found in your organization',
    ],
    [
      'sharing with an unknown school',
      'files/share',
      send('POST', { ...share('f-mine', 's-9'), targetType: 'SCHOOL' }),
      403,
      'No se encontró esa escuela en tu organización',
      'That school wasn’t found in your organization',
    ],
    [
      'sharing with an unknown group',
      'files/share',
      send('POST', { ...share('f-mine', 'g-9'), targetType: 'CLASS_GROUP' }),
      403,
      'No se encontró ese grupo en tu organización',
      'That group wasn’t found in your organization',
    ],
  ];

  it.each(refusals)('@FR-LOC-001.9 refuses %s', async (_name, path, init, status, es, en) => {
    for (const [language, message] of [
      [undefined, es],
      ['es', es],
      ['en', en],
    ] as const) {
      expect(await call(path, language, init)).toMatchObject({ status, body: { statusCode: status, message } });
    }
  });

  it('@FR-LOC-001.9 refuses deleting a course whose quizzes have answers', async () => {
    world.attempts = true;
    for (const [language, message] of [
      ['es', 'Tiene quizzes con respuestas de estudiantes; no se puede eliminar'],
      ['en', 'It has quizzes with student answers, so it can’t be deleted'],
    ]) {
      expect(await call('courses/C1', language, { method: 'DELETE', user: 'u-admin' })).toMatchObject({
        status: 409,
        body: { message },
      });
    }
  });

  it.each([
    ['color', 'PURPLE', 'Color de curso inválido', 'That course color isn’t valid'],
    ['icon', 'rocket', 'Ícono de curso inválido', 'That course icon isn’t valid'],
  ])('@FR-LOC-001.9 refuses an unknown %s', async (field, value, es, en) => {
    for (const [language, message] of [
      ['es', es],
      ['en', en],
    ]) {
      expect(await call('courses/C1/appearance', language, send('PATCH', { [field]: value }))).toMatchObject({
        status: 400,
        body: { message: [message] },
      });
    }
  });
});
