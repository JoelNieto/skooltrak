import { ApiExceptionFilter, AuthModule } from '@/auth';
import { createValidationPipe } from '@/auth/errors';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService as AuthPrismaService } from '../../../../../libs/auth/src/lib/prisma.service';
import { GradeAccessService } from '../grades/grade-access.service';
import { PrismaService } from '../prisma.service';
import { QuizGradebookService } from './quiz-gradebook.service';
import { QuizGradingService } from './quiz-grading.service';
import { QuizExtensionsService } from './quiz-extensions.service';
import { QuizResultsService } from './quiz-results.service';
import { quizStore } from './quiz-store.fake';
import { QuizzesController } from './quizzes.controller';
import { QuizzesService } from './quizzes.service';

jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

const BOTH = ['MANAGE_QUIZZES', 'MANAGE_GRADES'];
/** Each caller's role and permissions. */
const PEOPLE: Record<string, [string, string[]]> = {
  'u-ana': ['TEACHER', BOTH],
  'u-beto': ['TEACHER', BOTH],
  'u-student': ['STUDENT', ['VIEW_QUIZZES']],
  'u-quizzes': ['TEACHER', ['MANAGE_QUIZZES']],
  'u-grades': ['TEACHER', ['MANAGE_GRADES']],
};

const authPrisma = {
  user: {
    findUnique: async ({ where }: { where: { id: string } }) => {
      const [name, permissions] = PEOPLE[where.id];
      return {
        id: where.id,
        organizationId: 'org-1',
        language: null,
        banned: false,
        banExpires: null,
        role: { name, permissions: permissions.map((descriptiveId) => ({ descriptiveId })) },
      };
    },
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

describe('/v1/quizzes/:id/gradebook over HTTP (ACA-004-S07) @FR-ACA-004.18 @FR-ACA-004.19', () => {
  let app: INestApplication;
  let baseUrl: string;
  const store = quizStore();
  const closes = new Date('2026-01-10T15:00:00Z');

  const call = async (method: string, body?: object, { user = 'u-ana', language = 'es' } = {}) => {
    const response = await fetch(`${baseUrl}/v1/quizzes/quiz/gradebook`, {
      method,
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: user }, 'test-secret')}`,
        'content-type': 'application/json',
        'accept-language': language,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [QuizzesController],
      providers: [
        QuizzesService,
        QuizResultsService,
        QuizExtensionsService,
        QuizGradingService,
        QuizGradebookService,
        GradeAccessService,
        { provide: PrismaService, useValue: store.prisma },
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

    store.seed({ id: 'quiz', title: 'Fracciones' });
    store.seedQuestion({ id: 'one', quizId: 'quiz', type: 'SINGLE_CHOICE', question: 'a', points: 2, position: 0 });
    store.seedSchedule({ quizId: 'quiz', classGroupId: 'GA', opensAt: closes, closesAt: closes });
    store.seedAttempt({ quizId: 'quiz', score: 1, submittedAt: closes, gradedAt: closes });
  });

  afterAll(async () => {
    await app?.close();
    jest.restoreAllMocks();
  });

  it.each(['u-student', 'u-quizzes', 'u-grades'])('needs both permissions: refuses %s', async (user) => {
    for (const [method, body] of [['GET'], ['PATCH', { counts: false }], ['POST', { cells: [] }]] as const) {
      const response = await call(method, body, { user });
      expect([method, response.status]).toEqual([method, 403]);
    }
    expect(store.writes).toEqual([]);
  });

  it.each([
    ['es', 'Quiz no encontrado'],
    ['en', 'Quiz not found'],
  ])('is not found by another teacher (%s)', async (language, message) => {
    expect(await call('GET', undefined, { user: 'u-beto', language })).toMatchObject({ status: 404, body: { message } });
  });

  const cell = { studentId: 's-sara', grade: 3, version: null };
  const SETTINGS = { counts: true, bucketId: 'B-exams', periodId: 'T1' };

  it.each([
    ['PATCH', {}, 'counts debe ser verdadero o falso', 'counts must be true or false'],
    ['PATCH', { counts: true }, 'Para que el quiz cuente para la nota, elige su categoría y periodo', 'For the quiz to count toward the grade, choose its category and period'],
    ['PATCH', { ...SETTINGS, bucketId: 'B-other' }, 'La categoría no es de este curso', 'The category isn’t part of this course'],
    ['PATCH', { ...SETTINGS, periodId: 'T-old' }, 'El periodo no es del año escolar actual de la escuela', 'The period isn’t part of the school’s current year'],
    ['POST', { cells: [] }, 'Elige entre 1 y 1000 notas para enviar', 'Choose between 1 and 1000 grades to send'],
    ['POST', {}, 'Elige entre 1 y 1000 notas para enviar', 'Choose between 1 and 1000 grades to send'],
    ['POST', { cells: Array(1001).fill(cell) }, 'Elige entre 1 y 1000 notas para enviar', 'Choose between 1 and 1000 grades to send'],
    ['POST', { cells: [cell, cell] }, 'Un estudiante está repetido', 'A student is repeated'],
    ['POST', { cells: [{ ...cell, grade: '3' }] }, 'grade', 'grade'],
  ] as const)('refuses %s %# with 400 in both languages', async (method, body, es, en) => {
    for (const [language, message] of [['es', es], ['en', en]]) {
      const response = await call(method, body, { language });
      expect(response.status).toBe(400);
      expect([response.body.message].flat().join(' ')).toContain(message);
    }
    expect(store.writes).toEqual([]);
  });

  it('saves the settings, sends, and tells in both languages what no longer can change', async () => {
    expect((await call('GET')).body).toMatchObject({ counts: false, reasons: ['NOT_COUNTING'] });
    expect((await call('POST', { cells: [cell] }, { language: 'en' })).body.message).toBe(
      'Mark the quiz as counting toward the grade and choose its category and period',
    );
    expect(await call('PATCH', SETTINGS)).toMatchObject({ status: 200, body: { canSend: true } });
    for (const [language, message] of [
      ['es', 'Las notas cambiaron mientras decidías; revísalas antes de enviar'],
      ['en', 'The grades changed while you were deciding. Review them before sending'],
    ]) {
      expect(await call('POST', { cells: [{ ...cell, grade: 4 }] }, { language })).toMatchObject({
        status: 409,
        body: { code: 'QUIZ_GRADES_CHANGED', message },
      });
    }
    expect(await call('POST', { cells: [cell] })).toMatchObject({
      status: 200,
      body: { column: { title: 'Fracciones', published: false }, cells: [{ change: 'SAME' }] },
    });
    expect((await call('PATCH', { counts: false }, { language: 'en' })).body.message).toBe(
      'This quiz already has a gradebook column. Change its title, category and period there',
    );
  });
});
