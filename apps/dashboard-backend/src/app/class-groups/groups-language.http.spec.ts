jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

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
import { HabitEvaluationsController } from '../habit-evaluations/habit-evaluations.controller';
import { HabitEvaluationsService } from '../habit-evaluations/habit-evaluations.service';
import { HabitMetricsController } from '../habit-metrics/habit-metrics.controller';
import { HabitMetricsService } from '../habit-metrics/habit-metrics.service';
import { PrismaService } from '../prisma.service';
import { ClassGroupsController } from './class-groups.controller';
import { ClassGroupsService } from './class-groups.service';

/** LOC-001-S16: every refusal of groups, habit criteria and habit evaluations, in Spanish and English with one status. */

const USERS: Record<string, { role: string; organizationId: string }> = {
  'u-teacher': { role: 'TEACHER', organizationId: 'org-1' },
  'u-other': { role: 'TEACHER', organizationId: 'org-1' },
  'u-admin': { role: 'ADMIN', organizationId: 'org-1' },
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

const world = { custom: true, metrics: [] as Row[] };
const metric = (id: string, name: string, schoolId: string | null) => ({
  id,
  name,
  description: null,
  active: true,
  order: 0,
  schoolId,
});
const groups: Row = {
  G1: { id: 'G1', organizationId: 'org-1', schoolId: 's-1', studyPlanId: 'p-1', teacher: { userId: 'u-teacher' } },
  'G-other': { id: 'G-other', organizationId: 'org-2', schoolId: 's-2', studyPlanId: 'p-2', teacher: null },
};
const matches = (row: Row, where: Row = {}): boolean =>
  Object.entries(where).every(([key, value]) =>
    key === 'OR' ? (value as Row[]).some((one) => matches(row, one)) : row[key] === value,
  );

const prisma: Row = {
  organization: authPrisma.organization,
  $transaction: async (run: (tx: Row) => Promise<unknown>) => run(prisma),
  school: { findUnique: async ({ where }: Row) => (where.id === 's-1' ? { organizationId: 'org-1' } : null) },
  course: { findUnique: async () => null },
  classGroup: { findUnique: async ({ where }: Row) => groups[where.id] ?? null },
  studyPlan: { count: async ({ where }: Row) => (where.id === 'p-1' ? 1 : 0) },
  teacher: {
    count: async () => 0,
    findUnique: async ({ where }: Row) => (where.userId === 'u-teacher' ? { id: 'T1' } : null),
  },
  period: { findUnique: async () => ({ year: 2026, schoolId: 's-1' }) },
  habitMetric: {
    count: async () => (world.custom ? 1 : 0),
    findMany: async ({ where }: Row) => world.metrics.filter((row) => matches(row, where)),
    findFirst: async ({ where }: Row) => world.metrics.find((row) => matches(row, where)) ?? null,
    findUnique: async ({ where }: Row) => world.metrics.find((row) => row.id === where.id) ?? null,
  },
  habitEvaluation: {
    findUnique: async () => null,
    groupBy: async () => [{ habitMetricId: 'M1', _count: { _all: 2 } }],
  },
};

describe('groups and habits in the reader’s language (LOC-001-S16)', () => {
  let app: INestApplication;
  let baseUrl: string;

  type Init = { user?: string; method?: string; body?: object };
  const call = async (path: string, language: string, init: Init) => {
    const response = await fetch(`${baseUrl}/v1/${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: init.user ?? 'u-teacher' }, 'test-secret')}`,
        'content-type': 'application/json',
        'accept-language': language,
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [ClassGroupsController, HabitMetricsController, HabitEvaluationsController],
      providers: [
        ClassGroupsService,
        HabitMetricsService,
        HabitEvaluationsService,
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

  beforeEach(() =>
    Object.assign(world, {
      custom: true,
      metrics: [metric('M1', 'Orden', 's-1'), metric('G-M', 'Aseo', null)],
    }),
  );

  const send = (method: string, body: object = {}, user = 'u-admin'): Init => ({ method, body, user });
  const admin: Init = { user: 'u-admin' };
  const evaluation = (over: object = {}, user?: string) =>
    send('POST', { classGroupId: 'G1', periodId: 'P1', habitMetricId: 'M1', studentEvaluations: [], ...over }, user);

  type Refusal = [name: string, path: string, init: Init, status: number, es: string, en: string];
  const NOT_FOUND = ['Grupo no encontrado', 'Group not found'] as const;
  const DENIED = ['El grupo no pertenece a tu organización', "The group doesn't belong to your organization"] as const;

  const refusals: Refusal[] = [
    ['an unknown group', 'class-groups/G9', {}, 404, ...NOT_FOUND],
    ['another organization’s group', 'class-groups/G-other', {}, 403, ...DENIED],
    ['another organization’s groups', 'class-groups/by-organization/org-2', {}, 403, ...DENIED],
    ['the groups of an unknown course', 'class-groups/by-course/C9', {}, 404, 'Curso no encontrado', 'Course not found'],
    [
      'a plan of another school',
      'class-groups',
      send('POST', { name: 'A', schoolId: 's-1', studyPlanId: 'p-9' }),
      400,
      'El plan de estudio no pertenece a la escuela del grupo',
      'The study plan isn’t part of the group’s school',
    ],
    [
      'a homeroom teacher of another organization',
      'class-groups',
      send('POST', { name: 'A', schoolId: 's-1', studyPlanId: 'p-1', teacherId: 'T9' }),
      400,
      'El docente no pertenece a tu organización',
      'The teacher doesn’t belong to your organization',
    ],
    ['an unknown habit', 'habit-metrics/schools/s-1/M9', send('PATCH'), 404, 'Hábito no encontrado', 'Habit not found'],
    [
      'a habit without a name',
      'habit-metrics/schools/s-1',
      send('POST', { name: ' ' }),
      400,
      'El nombre del hábito es obligatorio',
      'The habit needs a name',
    ],
    [
      'a habit name already used',
      'habit-metrics/schools/s-1',
      send('POST', { name: 'orden' }),
      409,
      'Ya existe un hábito con ese nombre en el colegio',
      'The school already has a habit with that name',
    ],
    [
      'customizing twice',
      'habit-metrics/schools/s-1/customize',
      send('POST'),
      409,
      'El colegio ya usa hábitos propios',
      'The school already uses its own habits',
    ],
    [
      'deleting an evaluated habit',
      'habit-metrics/schools/s-1/M1',
      send('DELETE'),
      400,
      'El hábito tiene evaluaciones; desactívalo en lugar de eliminarlo',
      'This habit has evaluations. Deactivate it instead of deleting it',
    ],
    [
      'going back with an evaluated habit of its own',
      'habit-metrics/schools/s-1/restore',
      send('POST'),
      400,
      'Hay evaluaciones en hábitos propios sin un hábito global con el mismo nombre; no se puede volver a los globales',
      'Some of the school’s own habits have evaluations and no global habit with the same name, so you can’t go back to the global ones',
    ],
    [
      'saving without a teacher record',
      'habit-evaluations',
      evaluation(),
      404,
      'No se encontró un docente para este usuario',
      'No teacher record was found for this user',
    ],
    [
      'a habit the school doesn’t use',
      'habit-evaluations',
      evaluation({ habitMetricId: 'G-M' }, 'u-teacher'),
      400,
      'El hábito no corresponde al colegio',
      'The habit isn’t one the school uses',
    ],
    ['the evaluations of an unknown group', 'habit-evaluations/by-group?classGroupId=G9', {}, 404, ...NOT_FOUND],
    ['another organization’s evaluations', 'habit-evaluations/by-group?classGroupId=G-other', admin, 403, ...DENIED],
    [
      'a colleague’s group',
      'habit-evaluations/by-group?classGroupId=G1',
      { user: 'u-other' },
      403,
      'No tienes permiso para gestionar las evaluaciones de hábitos de este grupo',
      'You don’t have permission to manage habit evaluations for this group',
    ],
    [
      'an unknown evaluation',
      'habit-evaluations/E9',
      admin,
      404,
      'Evaluación de hábitos no encontrada',
      'Habit evaluation not found',
    ],
  ];

  it.each(refusals)('@FR-LOC-001.9 %s', async (_name, path, init, status, es, en) => {
    const spanish = await call(path, 'es', init);
    const english = await call(path, 'en', init);

    expect([spanish.status, english.status]).toEqual([status, status]);
    expect(spanish.body.message).toBe(es);
    expect(english.body.message).toBe(en);
  });
});
