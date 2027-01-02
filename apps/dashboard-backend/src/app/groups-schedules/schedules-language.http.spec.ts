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
import { PrismaService } from '../prisma.service';
import { GroupsSchedulesController } from './groups-schedules.controller';
import { GroupsSchedulesService } from './groups-schedules.service';
import { MyScheduleService } from './my-schedule.service';

/** LOC-001-S16: every refusal of a group's weekly schedule, in Spanish and English with one status. */

const authPrisma = {
  user: {
    findUnique: async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      organizationId: 'org-1',
      language: null,
      banned: false,
      banExpires: null,
      role: { name: 'ADMIN', permissions: Object.values(Perm).map((descriptiveId) => ({ descriptiveId })) },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const groups: Row = {
  G1: { id: 'G1', organizationId: 'org-1', schoolId: 's-1' },
  'G-other': { id: 'G-other', organizationId: 'org-2', schoolId: 's-2' },
};
const named = { classGroup: { name: '7°A' }, course: { name: 'Arte', subject: { name: 'Expresiones Artísticas' } } };
/** What the group already has on Thursday, and what the teacher of `C-busy` has elsewhere on Monday. */
const own = { id: 'A', weekday: 'THURSDAY', startTime: '12:30', endTime: '13:15', ...named };
const elsewhere = { id: 'B', weekday: 'MONDAY', startTime: '07:00', endTime: '07:45', classGroup: { name: '7°B' } };

const prisma: Row = {
  classGroup: { findUnique: async ({ where }: Row) => groups[where.id] ?? null },
  course: {
    count: async ({ where }: Row) => (where.id === 'C-foreign' ? 0 : 1),
    findUnique: async ({ where }: Row) => ({
      teacherId: 'T1',
      teacher: where.id === 'C-nameless' ? null : { user: { firstName: 'Ana', lastName: 'Castillo' } },
    }),
  },
  classGroupWeeklySchedule: {
    findUnique: async () => null,
    findMany: async ({ where }: Row) =>
      (typeof where.classGroupId === 'string' ? [own] : [elsewhere]).filter((row) => row.weekday === where.weekday),
  },
};

describe('schedules in the reader’s language (LOC-001-S16)', () => {
  let app: INestApplication;
  let baseUrl: string;

  type Init = { method?: string; body?: object };
  const call = async (path: string, language: string, init: Init) => {
    const response = await fetch(`${baseUrl}/v1/groups-schedules${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: 'u-admin' }, 'test-secret')}`,
        'content-type': 'application/json',
        'accept-language': language,
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    const body = (await response.json()) as { message: string };
    return { status: response.status, message: body.message.replace(/\u00a0/g, ' ') };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [GroupsSchedulesController],
      providers: [
        GroupsSchedulesService,
        { provide: MyScheduleService, useValue: {} },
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

  afterAll(() => app.close());

  const add = (over: object) => ({
    method: 'POST',
    body: { classGroupId: 'G1', courseId: 'C1', weekday: 'FRIDAY', startTime: '07:00', endTime: '07:45', ...over },
  });

  it.each([
    [
      'a class of the group at that time',
      '',
      add({ weekday: 'THURSDAY', startTime: '12:40', endTime: '13:25' }),
      409,
      '7°A ya tiene Expresiones Artísticas el jueves de 12:30 p. m. a 1:15 p. m.',
      '7°A already has Expresiones Artísticas on Thursday from 12:30 PM to 1:15 PM',
    ],
    [
      'a teacher who is with another group',
      '',
      add({ weekday: 'MONDAY', startTime: '07:30', endTime: '08:15' }),
      409,
      'Ana Castillo ya tiene clase con 7°B el lunes de 7:00 a. m. a 7:45 a. m.',
      'Ana Castillo already has a class with 7°B on Monday from 7:00 AM to 7:45 AM',
    ],
    [
      'a teacher with no name',
      '',
      add({ courseId: 'C-nameless', weekday: 'MONDAY', startTime: '07:30', endTime: '08:15' }),
      409,
      'El docente ya tiene clase con 7°B el lunes de 7:00 a. m. a 7:45 a. m.',
      'The teacher already has a class with 7°B on Monday from 7:00 AM to 7:45 AM',
    ],
    [
      'an end before the start',
      '',
      add({ startTime: '10:00', endTime: '09:00' }),
      400,
      'La hora de fin debe ser posterior a la de inicio (formato HH:mm)',
      'The end time must be later than the start time (HH:mm format)',
    ],
    [
      'a course of another school',
      '',
      add({ courseId: 'C-foreign' }),
      400,
      'El curso no pertenece a la escuela del grupo',
      'The course isn’t part of the group’s school',
    ],
    ['a group that doesn’t exist', '', add({ classGroupId: 'nope' }), 404, 'Grupo no encontrado', 'Group not found'],
    [
      'a group the caller has no access to',
      '/by-class-group/G-other',
      {},
      403,
      'No tienes acceso al horario de este grupo',
      'You don’t have access to this group’s schedule',
    ],
    ['a class that doesn’t exist', '/nope', { method: 'DELETE' }, 404, 'Horario no encontrado', 'Schedule not found'],
  ])('refuses %s', async (_, path, init: Init, status, es, en) => {
    expect(await call(path, 'es', init)).toEqual({ status, message: es });
    expect(await call(path, 'en', init)).toEqual({ status, message: en });
  });
});
