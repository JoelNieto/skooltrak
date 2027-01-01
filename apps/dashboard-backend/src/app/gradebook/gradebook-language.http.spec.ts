jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../courses/courses.service', () => ({ CoursesService: class {} }));

import { ApiExceptionFilter, AuthModule, Perm } from '@/auth';
import { createValidationPipe } from '@/auth/errors';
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
import { CoursesService } from '../courses/courses.service';
import { GradeAccessService } from '../grades/grade-access.service';
import { GradesController } from '../grades/grades.controller';
import { GradesService } from '../grades/grades.service';
import { CLOCK } from '../home/home-time';
import { PrismaService } from '../prisma.service';
import { StudentGradesController } from '../student-grades/student-grades.controller';
import { StudentGradesService } from '../student-grades/student-grades.service';
import { GradebookController } from './gradebook.controller';
import { GradebookService } from './gradebook.service';

/**
 * LOC-001-S15: every refusal of the gradebook and of grades, and the gradebook's CSV, in Spanish and in
 * English with the same status.
 */

const ROLES: Record<string, string> = { 'u-teacher': 'TEACHER', 'u-other': 'TEACHER', 'u-admin': 'ORG_ADMIN' };

const authPrisma = {
  user: {
    findUnique: async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      organizationId: 'org-1',
      language: null,
      banned: false,
      banExpires: null,
      role: {
        name: ROLES[where.id],
        permissions: [{ descriptiveId: Perm.VIEW_GRADES }, { descriptiveId: Perm.MANAGE_GRADES }],
      },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const NOW = new Date('2026-11-20T12:00:00.000Z');
const LOADED = new Date('2026-11-19T12:00:00.000Z');
const d = (n: number) => new Prisma.Decimal(n);

function newWorld() {
  return {
    metric: true,
    closed: false,
    /** What others commit between the first reads and the transaction. */
    gone: false,
    rowGone: false,
    periods: [
      { id: 'T1', year: 2026, name: 'Trimestre 3', shortName: 'T3', startDate: new Date('2026-09-01'), endDate: new Date('2099-11-30'), schoolId: null },
      { id: 'T0', year: 2026, name: 'Trimestre 2', shortName: 'T2', startDate: new Date('2026-05-01'), endDate: new Date('2026-06-30'), schoolId: null },
      { id: 'OTHER', year: 2026, name: 'Ajeno', shortName: 'A', startDate: new Date('2026-09-01'), endDate: new Date('2026-11-30'), schoolId: 's-9' },
    ] as Row[],
    grades: [
      { id: 'G1', courseId: 'C1', periodId: 'T1', published: false },
      { id: 'GP', courseId: 'C1', periodId: 'T1', published: true },
      { id: 'G-old', courseId: 'C1', periodId: 'T0', published: false },
    ] as Row[],
    rows: [
      { id: 'SG1', gradeId: 'GP', studentId: 'st-1', score: d(4.25), excused: false, comments: null, updatedAt: LOADED },
    ] as Row[],
  };
}

let world = newWorld();

const student = {
  id: 'st-1',
  firstName: 'Ana',
  fatherName: 'Pérez',
  documentId: '8-1',
  classGroup: null,
  user: null,
};

const prisma: Row = {
  organization: authPrisma.organization,
  school: {
    findFirst: async ({ where }: Row) => (where.id === 's-1' ? { id: 's-1' } : null),
    findUnique: async () => ({ timezone: 'America/Panama', gradeGraceDays: 5 }),
  },
  teacher: { findFirst: async ({ where }: Row) => ({ id: where.userId === 'u-teacher' ? 'teacher-1' : 'teacher-2' }) },
  course: {
    findUnique: async ({ where }: Row) =>
      where.id === 'C1'
        ? { id: 'C1', organizationId: 'org-1', schoolId: 's-1', studyPlanId: 'P1', teacherId: 'teacher-1' }
        : null,
    findUniqueOrThrow: async () => ({
      id: 'C1',
      schoolId: 's-1',
      name: 'Matemáticas 7°',
      organizationId: 'org-1',
      school: { id: 's-1', currentYear: 2026, timezone: 'America/Panama', gradeGraceDays: 5 },
      studyPlan: {
        gradeMetric: world.metric
          ? { minimum: d(1), maximum: d(5), minimumApproval: d(3), minimumExcellence: d(4.5) }
          : null,
      },
    }),
  },
  period: {
    findUnique: async ({ where }: Row) => world.periods.find((p) => p['id'] === where.id) ?? null,
    findMany: async () => world.periods.filter((p) => !p['schoolId']),
    count: async () => 0,
  },
  schoolPeriodClosure: {
    findUnique: async () => (world.closed ? { id: 'closure' } : null),
    findMany: async () => [],
  },
  student: {
    findMany: async () => [student],
    count: async ({ where }: Row) => (where.id === 'st-1' ? 1 : 0),
  },
  gradeBucket: {
    findMany: async () => [{ id: 'B1', name: 'Tareas', weight: d(100) }],
    count: async ({ where }: Row) => (where.id === 'B1' ? 1 : 0),
  },
  assignment: {
    findUnique: async ({ where }: Row) =>
      where.id === 'A1' ? { courseId: 'C1', title: 'Ensayo', date: NOW, grade: { id: 'G1' } } : null,
  },
  grade: {
    findUnique: async ({ where }: Row) => world.grades.find((g) => g['id'] === where.id) ?? null,
    findMany: async ({ where }: Row) =>
      where.id
        ? world.grades.filter((g) => where.id.in.includes(g['id']))
        : [
            {
              id: 'GP',
              title: 'Taller',
              date: NOW,
              published: true,
              publishedAt: NOW,
              assignment: null,
              quiz: null,
              bucketId: 'B1',
              studentGrades: world.rows,
            },
          ],
  },
  studentGrade: {
    findUnique: async ({ where, select }: Row) => {
      // Read again once the column is held.
      if (world.rowGone && !select?.gradeId) return null;
      const row = world.rows.find((r) => r['id'] === where.id);
      if (!row) return where.gradeId_studentId ? world.rows[0] : null;
      return { ...row, grade: world.grades.find((g) => g['id'] === row['gradeId']) };
    },
    findUniqueOrThrow: async () => world.rows[0],
    findMany: async () => world.rows,
    createMany: async () => ({ count: 0 }),
    update: async () => world.rows[0],
    delete: async () => world.rows[0],
  },
  // `holdColumns` asks for the columns; the other raw queries only lock score rows.
  $queryRaw: async (strings: TemplateStringsArray, ids?: Prisma.Sql) =>
    strings[0].includes('FROM "grades"') && !world.gone
      ? world.grades.filter((g) => ids?.values.includes(g['id']))
      : [],
  $transaction: async (run: (tx: Row) => unknown) => run(prisma),
};

describe('the gradebook and grades in the reader’s language (LOC-001-S15)', () => {
  let app: INestApplication;
  let baseUrl: string;

  const call = async (
    path: string,
    language?: string,
    init: { user?: string; method?: string; body?: object } = {},
  ) => {
    const response = await fetch(`${baseUrl}/v1/${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: init.user ?? 'u-teacher' }, 'test-secret')}`,
        'content-type': 'application/json',
        ...(language && { 'accept-language': language }),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    const text = response.headers.get('content-type')?.includes('json');
    return {
      status: response.status,
      vary: response.headers.get('vary'),
      disposition: response.headers.get('content-disposition'),
      body: text ? await response.json() : new TextDecoder('utf-8', { ignoreBOM: true }).decode(await response.arrayBuffer()),
    };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [GradebookController, GradesController, StudentGradesController],
      providers: [
        GradebookService,
        GradesService,
        GradeAccessService,
        StudentGradesService,
        { provide: CoursesService, useValue: {} },
        { provide: CLOCK, useValue: { now: () => NOW } },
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

  type Init = { user?: string; method?: string; body?: object };
  type Refusal = [name: string, setup: () => void, path: string, init: Init, status: number, es: string, en: string];

  const none = () => undefined;
  const closed = () => (world.closed = true);
  const send = (method: string, body: object, user?: string): Init => ({ method, body, user });
  const cell = (over: object = {}) => ({ gradeId: 'G1', studentId: 'st-1', score: 4, updatedAt: null, ...over });
  const save = (cells: object[], periodId = 'T1', user?: string) => send('PUT', { periodId, cells }, user);
  const column = (over: object = {}) =>
    send('POST', { courseId: 'C1', periodId: 'T1', bucketId: 'B1', title: 'Quiz', date: '2026-11-20', ...over });

  const refusals: Refusal[] = [
    ['another teacher’s course', none, 'gradebook/C1', { user: 'u-other' }, 403,
      'Solo puedes calificar tus propios cursos', 'You can only grade your own courses'],
    ['another school', none, 'gradebook/courses?schoolId=s-9', {}, 403,
      'La escuela no pertenece a tu organización', "The school doesn't belong to your organization"],
    ['no school', none, 'gradebook/courses', {}, 400, 'Falta indicar la escuela', 'A school is required'],
    ['an unknown course', none, 'gradebook/C9', {}, 404, 'Curso no encontrado', 'Course not found'],
    ['a period of another year', none, 'gradebook/C1?periodId=OLD', {}, 400,
      'El periodo no pertenece al año escolar actual', 'The period isn’t in the current school year'],
    ['a group without students', none, 'gradebook/C1?classGroupId=G9', {}, 400,
      'El grupo no tiene estudiantes en este curso', 'The group has no students in this course'],
    ['a save without a scale', () => (world.metric = false), 'gradebook/C1/cells', save([cell()]), 400,
      'Escala de notas no configurada', "The grading scale isn't set up"],
    ['a save in a period in review', none, 'gradebook/C1/cells', save([cell({ gradeId: 'G-old' })], 'T0'), 409,
      'El periodo Trimestre 2 ya no admite cambios. Pide a la administración que lo modifique.',
      'The period Trimestre 2 no longer takes changes. Ask the administration to make them.'],
    ['a save in a closed period', closed, 'gradebook/C1/cells', save([cell()], 'T1', 'u-admin'), 409,
      'El periodo Trimestre 3 está cerrado', 'The period Trimestre 3 is closed'],
    ['publishing in a closed period', closed, 'gradebook/C1/publish', send('POST', { gradeIds: ['G1'] }), 409,
      'El periodo Trimestre 3 está cerrado', 'The period Trimestre 3 is closed'],
    ['publishing another course’s column', none, 'gradebook/C1/publish', send('POST', { gradeIds: ['G9'] }), 400,
      'La calificación no pertenece a este curso y periodo', "The grade isn't part of this course and period"],
    ['an unknown cell history', none, 'gradebook/cells/SG9/history', {}, 404,
      'Calificación no encontrada', 'Grade not found'],
    ['a column in a category of another course', none, 'grades', column({ bucketId: 'B9' }), 400,
      'La ponderación no pertenece a este curso', "The grade category isn't part of this course"],
    ['a column in a period of another school', none, 'grades', column({ periodId: 'OTHER' }), 400,
      'El periodo no corresponde al calendario del colegio', "The period isn't part of the school's calendar"],
    ['a column linked to another course’s assignment', none, 'grades', column({ assignmentId: 'A9' }), 400,
      'La asignación no pertenece a este curso', "The assignment isn't part of this course"],
    ['a column linked to a taken assignment', none, 'grades', column({ assignmentId: 'A1' }), 409,
      'Esta asignación ya tiene una calificación', 'This assignment already has a grade'],
    ['a new column in a closed period', closed, 'grades', column(), 409,
      'El periodo Trimestre 3 está cerrado', 'The period Trimestre 3 is closed'],
    ['moving a column', none, 'grades', send('PATCH', { id: 'G1', courseId: 'C9' }), 400,
      'No se puede mover una calificación a otro curso o estudiante', "A grade can't be moved to another course or student"],
    ['a teacher unpublishing', none, 'grades', send('PATCH', { id: 'GP', published: false }), 403,
      'Solo un administrador puede despublicar calificaciones', 'Only an administrator can unpublish grades'],
    ['a score for a student outside the course', none, 'student-grades',
      send('POST', { gradeId: 'G1', studentId: 'st-9', score: 4 }), 400,
      'El estudiante no pertenece a este curso', "The student isn't in this course"],
    ['moving a score', none, 'student-grades', send('PATCH', { id: 'SG1', studentId: 'st-9' }), 400,
      'No se puede mover una calificación a otro curso o estudiante', "A grade can't be moved to another course or student"],
    ['changing a published score without a reason', none, 'student-grades', send('PATCH', { id: 'SG1', score: 2 }), 400,
      'Indica el motivo del cambio', 'Give the reason for the change'],
    ['a score in a closed period', closed, 'student-grades', send('PATCH', { id: 'SG1', score: 2 }), 409,
      'El periodo Trimestre 3 está cerrado', 'The period Trimestre 3 is closed'],
    ['deleting a published score', none, 'student-grades/SG1', { method: 'DELETE' }, 409,
      'Esta nota está publicada: no se puede eliminar. Cámbiala e indica el motivo',
      'This score is published, so it can’t be deleted. Change it and give a reason'],
    ['publishing a column removed meanwhile', () => (world.gone = true), 'gradebook/C1/publish',
      send('POST', { gradeIds: ['G1'] }), 400,
      'La calificación no pertenece a este curso y periodo', "The grade isn't part of this course and period"],
    ['a score whose column was removed meanwhile', () => (world.gone = true), 'student-grades',
      send('PATCH', { id: 'SG1', score: 2 }), 404, 'Calificación no encontrada', 'Grade not found'],
    ['a score removed meanwhile', () => (world.rowGone = true), 'student-grades',
      send('PATCH', { id: 'SG1', score: 2 }), 404, 'Calificación no encontrada', 'Grade not found'],
    ['an average without a course', none, 'student-grades/average?studentId=st-1', {}, 400,
      'Faltan el estudiante y el curso', 'A student and a course are required'],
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
    [
      undefined,
      'Hay valores inválidos; corrígelos antes de guardar',
      [
        'Entre 1 y 5',
        'Máximo un decimal',
        'Una nota exenta no lleva calificación',
        'El estudiante no pertenece a este curso',
        'La calificación no pertenece a este curso y periodo',
        'El comentario admite 500 caracteres como máximo',
        'Celda repetida',
      ],
    ],
    [
      'en',
      "Some values aren't valid. Fix them before saving",
      [
        'Between 1 and 5',
        'One decimal at most',
        "An excused grade can't have a score",
        "The student isn't in this course",
        "The grade isn't part of this course and period",
        'The comment can be up to 500 characters',
        'Repeated cell',
      ],
    ],
  ])('@FR-LOC-001.9 says why each cell is refused (%s)', async (language, message, reasons) => {
    const one = async (cells: object[]) => {
      const answer = await call('gradebook/C1/cells', language, save(cells));
      expect(answer).toMatchObject({ status: 400, body: { message } });
      return (answer.body as Row['body']).cells.map((c: Row) => c['reason']);
    };

    expect([
      ...(await one([cell({ score: 9 })])),
      ...(await one([cell({ score: 4.25 })])),
      ...(await one([cell({ excused: true })])),
      ...(await one([cell({ studentId: 'st-9' })])),
      ...(await one([cell({ gradeId: 'G-old' })])),
      ...(await one([cell({ comment: 'x'.repeat(501) })])),
      ...(await one([cell(), cell()])),
    ]).toEqual(reasons);
  });

  it.each([
    ['es', 'Otra persona cambió estas notas; revisa antes de guardar', 'Indica el motivo del cambio'],
    ['en', 'Someone else changed these grades. Review them before saving', 'Give the reason for the change'],
  ])('@FR-LOC-001.9 refuses a conflicting and an unexplained save (%s)', async (language, conflict, reason) => {
    expect(
      await call('gradebook/C1/cells', language, save([cell({ gradeId: 'GP', updatedAt: NOW.toISOString() })])),
    ).toMatchObject({ status: 409, body: { message: conflict, cells: [{ studentGradeId: 'SG1', score: 4.25 }] } });

    expect(
      await call('gradebook/C1/cells', language, save([cell({ gradeId: 'GP', updatedAt: LOADED.toISOString() })])),
    ).toMatchObject({ status: 400, body: { message: reason, cells: [{ gradeId: 'GP', studentId: 'st-1', reason }] } });
  });

  it.each([
    [undefined, 'Hay valores inválidos; corrígelos antes de guardar', 'La calificación no pertenece a este curso y periodo'],
    ['en', "Some values aren't valid. Fix them before saving", "The grade isn't part of this course and period"],
  ])('@FR-LOC-001.9 says why a column removed during a save is refused (%s)', async (language, message, reason) => {
    world.gone = true;

    expect(await call('gradebook/C1/cells', language, save([cell()]))).toMatchObject({
      status: 400,
      body: { message, cells: [{ gradeId: 'G1', studentId: 'st-1', reason }] },
    });
  });

  it.each([
    [undefined, 'calificaciones-matematicas-7-trimestre-3-sin-grupo.csv', 'Estudiante,Cédula,Taller,Promedio,Estado', 'Al día'],
    ['es', 'calificaciones-matematicas-7-trimestre-3-sin-grupo.csv', 'Estudiante,Cédula,Taller,Promedio,Estado', 'Al día'],
    ['en', 'grades-matematicas-7-trimestre-3-no-group.csv', 'Student,ID number,Taller,Average,Status', 'On track'],
  ])('@FR-LOC-001.13 exports the CSV (%s)', async (language, file, header, status) => {
    const answer = await call('gradebook/C1/export', language);

    expect(answer.status).toBe(200);
    expect(answer.vary).toContain('Accept-Language');
    expect(answer.disposition).toBe(`attachment; filename="${file}"`);
    expect(answer.body).toBe(`\uFEFF${header}\r\nAna Pérez,8-1,4.3,4.3,${status}\r\n`);
  });
});
