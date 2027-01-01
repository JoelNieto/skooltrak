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
import { PrismaService } from '../prisma.service';
import { quizStore } from './quiz-store.fake';
import { StudentQuizzesController } from './student-quizzes.controller';
import { StudentQuizzesService } from './student-quizzes.service';

jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

const PEOPLE = {
  'u-ana': ['TEACHER', ['MANAGE_QUIZZES', 'VIEW_QUIZZES']],
  'u-student': ['STUDENT', ['VIEW_QUIZZES']],
  'u-guardian': ['PARENT', []],
} as const;

const authPrisma = {
  user: {
    findUnique: async ({ where }: { where: { id: keyof typeof PEOPLE } }) => {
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

describe('/v1/me/quizzes over HTTP (ACA-004-S04)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const store = quizStore();
  const texts: string[] = [];

  const call = async (
    method: string,
    path: string,
    body?: object,
    { user = 'u-student', language = 'es' }: { user?: string | null; language?: string } = {},
  ) => {
    const response = await fetch(`${baseUrl}/v1/me/${path}`, {
      method,
      headers: {
        ...(user && { authorization: `Bearer ${jwt.sign({ userId: user }, 'test-secret')}` }),
        'content-type': 'application/json',
        'accept-language': language,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    texts.push(text);
    return { status: response.status, body: text.startsWith('{') ? JSON.parse(text) : text };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [StudentQuizzesController],
      providers: [
        StudentQuizzesService,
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

    store.seed({ id: 'quiz' });
    store.seedQuestion({ id: 'qt', quizId: 'quiz', type: 'TEXT', question: '<p>a</p>', points: 1, position: 0 });
    store.seedQuestion(
      { id: 'qs', quizId: 'quiz', type: 'SINGLE_CHOICE', question: '<p>b</p>', points: 1, position: 1 },
      [{ id: 'o1', option: 'sí', isCorrect: true, position: 0 }],
    );
    store.seedSchedule({
      quizId: 'quiz',
      classGroupId: 'GA',
      opensAt: new Date('2020-01-01T00:00:00Z'),
      closesAt: new Date('2099-01-01T00:00:00Z'),
    });
  });

  afterAll(async () => {
    await app?.close();
    jest.restoreAllMocks();
  });

  const ENDPOINTS: [string, string][] = [
    ['GET', 'quizzes'],
    ['GET', 'quizzes/quiz'],
    ['POST', 'quizzes/quiz/attempt'],
    ['PUT', 'quiz-attempts/x/answers/qt'],
    ['POST', 'quiz-attempts/x/submit'],
  ];

  it('refuses no session, a guardian and whoever has no student record, on every endpoint', async () => {
    for (const [method, path] of ENDPOINTS) {
      const body = method === 'PUT' ? {} : undefined;
      expect([path, (await call(method, path, body, { user: null })).status]).toEqual([path, 401]);
      expect([path, (await call(method, path, body, { user: 'u-guardian' })).status]).toEqual([path, 403]);
      expect(await call(method, path, body, { user: 'u-ana', language: 'en' })).toMatchObject({ status: 403 });
    }
    expect(store.rows().attempts).toEqual([]);
  });

  it('lists, starts, saves and hands in, never sending the answer key', async () => {
    texts.length = 0;
    expect(await call('GET', 'quizzes')).toMatchObject({
      status: 200,
      body: { timezone: 'America/Panama', data: [{ id: 'quiz', status: 'OPEN' }] },
    });
    expect((await call('GET', 'quizzes/quiz')).body.questions).toBeUndefined();
    const started = await call('POST', 'quizzes/quiz/attempt');
    expect(started).toMatchObject({ status: 200, body: { status: 'IN_PROGRESS', oneAtATime: false } });
    const { id } = started.body.attempt;
    expect(await call('PUT', `quiz-attempts/${id}/answers/qs`, { optionIds: ['o1'] })).toMatchObject({
      status: 200,
      body: { answeredCount: 1, deadlineAt: '2099-01-01T00:00:00.000Z' },
    });
    expect((await call('PUT', `quiz-attempts/${id}/answers/qt`, { text: 'a\u0000b' })).status).toBe(200);
    expect((await call('GET', 'quizzes/quiz')).body.answers).toEqual([
      { questionId: 'qt', optionIds: [], text: 'ab' },
      { questionId: 'qs', optionIds: ['o1'], text: null },
    ]);
    expect(await call('POST', `quiz-attempts/${id}/submit`)).toMatchObject({
      status: 200,
      body: { status: 'HANDED_IN', attempt: { answeredCount: 2 } },
    });
    expect((await call('POST', 'quizzes/quiz/attempt', undefined, { language: 'en' })).body.message).toBe(
      'You’ve already handed in this quiz',
    );
    expect(texts.join('')).not.toMatch(/isCorrect|earned|comment/);
  });

  it('sends the score of a handed-in quiz without written answers, and the key only once it may', async () => {
    texts.length = 0;
    store.seed({ id: 'closed' });
    store.seedQuestion({ id: 'c1', quizId: 'closed', type: 'SINGLE_CHOICE', question: '<p>c</p>', points: 1, position: 0 }, [
      { id: 'c1-a', option: 'sí', isCorrect: true, position: 0 },
    ]);
    const schedule = { quizId: 'closed', classGroupId: 'GA', opensAt: new Date('2020-01-01T00:00:00Z') };
    store.seedSchedule({ ...schedule, closesAt: new Date('2099-01-01T00:00:00Z') });
    const { id } = (await call('POST', 'quizzes/closed/attempt')).body.attempt;
    await call('PUT', `quiz-attempts/${id}/answers/c1`, { optionIds: ['c1-a'] });
    expect((await call('POST', `quiz-attempts/${id}/submit`)).body.result).toEqual({
      status: 'SCORED',
      score: 1,
      answers: 'LATER',
    });
    await call('GET', 'quizzes');
    await call('GET', 'quizzes/closed');
    expect(texts.join('')).not.toMatch(/isCorrect|earned|comment|review|written/);

    store.rows().schedules.find((s) => s.quizId === 'closed')!.closesAt = new Date('2020-01-02T00:00:00Z');
    expect((await call('GET', 'quizzes/closed')).body).toMatchObject({
      result: { answers: 'SHOWN' },
      review: [{ id: 'c1', earned: 1, comment: null, options: [{ id: 'c1-a', isCorrect: true }] }],
    });
  });

  it('takes `soon` as true or false, and nothing else', async () => {
    store.seed({ id: 'far' });
    store.seedSchedule({
      quizId: 'far',
      classGroupId: 'GA',
      opensAt: new Date('2098-01-01T00:00:00Z'),
      closesAt: new Date('2099-01-01T00:00:00Z'),
    });
    const ids = async (query: string) =>
      (await call('GET', `quizzes${query}`)).body.data.map((q: { id: string }) => q.id);

    expect(await ids('')).toContain('far');
    expect(await ids('?soon=false')).toContain('far');
    expect(await ids('?soon=true')).not.toContain('far');
    expect((await call('GET', 'quizzes?soon=si')).status).toBe(400);
  });

  const options = ['Elige hasta 10 opciones', 'Choose up to 10 options'];
  it.each([
    [{ optionIds: 'o1' }, ...options],
    [{ optionIds: [1] }, ...options],
    [{ optionIds: null }, ...options],
    [{ optionIds: Array(11).fill('o1') }, ...options],
    [
      { text: 'a'.repeat(10_001) },
      'La respuesta no puede tener más de 10000 caracteres',
      'The answer can’t have more than 10000 characters',
    ],
    [{ text: null }, 'text debe ser un texto', 'text must be text'],
  ] as [object, string, string][])('refuses the answer %# in both languages', async (body, es, en) => {
    const inSpanish = await call('PUT', 'quiz-attempts/x/answers/qt', body);
    expect(inSpanish.status).toBe(400);
    expect(inSpanish.body.message).toContain(es);
    expect((await call('PUT', 'quiz-attempts/x/answers/qt', body, { language: 'en' })).body.message).toContain(en);
  });
});
