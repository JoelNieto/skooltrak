import { ApiExceptionFilter, AuthModule } from '@/auth';
import { createValidationPipe } from '@/auth/errors';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { json } from 'express';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService as AuthPrismaService } from '../../../../../libs/auth/src/lib/prisma.service';
import { GradeAccessService } from '../grades/grade-access.service';
import { PrismaService } from '../prisma.service';
import { QuizAnswersController } from './quiz-answers.controller';
import { useQuizBodyLimit } from './quiz-body-limit';
import { QuizGradebookService } from './quiz-gradebook.service';
import { QuizGradingService } from './quiz-grading.service';
import { QuizExtensionsService } from './quiz-extensions.service';
import { QuizResultsService } from './quiz-results.service';
import { quizStore } from './quiz-store.fake';
import { QuizzesController } from './quizzes.controller';
import { QuizzesService } from './quizzes.service';

jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

const PEOPLE = {
  'u-ana': ['TEACHER', ['MANAGE_QUIZZES', 'VIEW_QUIZZES']],
  'u-student': ['STUDENT', ['VIEW_QUIZZES']],
  'u-beto': ['TEACHER', ['MANAGE_QUIZZES', 'VIEW_QUIZZES']],
  'u-carla': ['TEACHER', ['MANAGE_QUIZZES', 'VIEW_QUIZZES', 'MANAGE_GRADES']],
  'u-guardian': ['PARENT', ['VIEW_QUIZZES']],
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

describe('/v1/quizzes over HTTP (ACA-004-S01)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const store = quizStore();

  const call = async (
    method: string,
    path: string,
    body?: object,
    { user = 'u-ana', language = 'es' }: { user?: string; language?: string } = {},
  ) => {
    const response = await fetch(`${baseUrl}/v1/quizzes${path}`, {
      method,
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: user }, 'test-secret')}`,
        'content-type': 'application/json',
        'accept-language': language,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    return { status: response.status, body: text.startsWith('{') ? JSON.parse(text) : text };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [QuizzesController, QuizAnswersController],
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
    // As `main.ts` does: the quiz parser first, then the 100 KB one that the auth module installs.
    app = moduleRef.createNestApplication({ bodyParser: false });
    useQuizBodyLimit(app, '/v1/quizzes');
    app.use(json());
    app.useGlobalPipes(createValidationPipe());
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
    jest.restoreAllMocks();
  });

  const question = {
    type: 'SINGLE_CHOICE',
    question: '<p>¿1 + 1?</p>',
    points: 1,
    options: [
      { option: ' 2 ', isCorrect: true },
      { option: '3', isCorrect: false },
    ],
  };

  it('creates, reads, saves, lists and deletes', async () => {
    const created = await call('POST', '', { title: '  Fracciones  ', courseId: 'C1', questions: [question] });
    expect(created).toMatchObject({
      status: 201,
      body: { title: 'Fracciones', state: 'DRAFT', course: { id: 'C1', name: 'Matemáticas 7' } },
    });
    expect(created.body.questions[0].options.map((o: { option: string }) => o.option)).toEqual(['2', '3']);

    const { id } = created.body;
    expect((await call('GET', `/${id}`)).body).toEqual(created.body);
    const saved = await call('PATCH', `/${id}`, { questions: created.body.questions, details: '<p>a</p>' });
    expect(saved).toMatchObject({ status: 200, body: { questions: created.body.questions, details: '<p>a</p>' } });
    expect((await call('GET', '?search=frac&orderBy=title&pageSize=5&courseId=C1&schoolId=SCH1')).body).toMatchObject({
      data: [{ id, questionCount: 1, totalPoints: 1 }],
      meta: { total: 1, page: 1, pageSize: 5 },
    });
    expect(await call('DELETE', `/${id}`)).toMatchObject({ status: 200, body: { id } });
    expect(await call('GET', `/${id}`, undefined, { language: 'en' })).toMatchObject({
      status: 404,
      body: { message: 'Quiz not found' },
    });
  });

  it('refuses whoever can’t manage quizzes, on every endpoint', async () => {
    for (const [method, path] of [['GET', ''], ['GET', '/x'], ['POST', ''], ['POST', '/x/copy'], ['PATCH', '/x'], ['DELETE', '/x'], ['PUT', '/x/schedules'], ['DELETE', '/x/schedules/GA'], ['GET', '/x/results'], ['GET', '/x/attempts/y'], ['POST', '/x/schedules/GA/publish'], ['DELETE', '/x/schedules/GA/publish'], ['GET', '/x/to-grade'], ['POST', '/x/extensions'], ['DELETE', '/x/extensions/y'], ['POST', '/x/questions/y/key/preview'], ['PUT', '/x/questions/y/key']]) {
      const body = method === 'POST' || method === 'PATCH' || method === 'PUT' ? { title: 'Q', courseId: 'C1' } : undefined;
      expect([method, path, (await call(method, path, body, { user: 'u-student' })).status]).toEqual([method, path, 403]);
    }
  });

  const base = { title: 'Q', courseId: 'C1' };
  const inQuestion = (change: object) => ({ ...base, questions: [{ ...question, ...change }] });

  it.each([
    [{ ...base, title: '   ' }, 'El título debe tener entre 1 y 200 caracteres', 'The title must have between 1 and 200 characters'],
    [{ ...base, title: 'a'.repeat(201) }, 'El título debe tener entre 1 y 200 caracteres', 'The title must have between 1 and 200 characters'],
    [{ title: 'Q' }, 'Elige el curso del quiz', 'Choose the quiz’s course'],
    [inQuestion({ type: 'MATCH' }), 'questions.0.El tipo de pregunta no es válido', 'questions.0.The type of question isn’t valid'],
    ...[0, 0.25, 0.7, 100.5, -1, '2'].map((points) => [
      inQuestion({ points }),
      'questions.0.Los puntos van de 0.5 a 100, de medio en medio',
      'questions.0.Points go from 0.5 to 100, in steps of 0.5',
    ]),
    [
      inQuestion({ options: [{ option: 'a'.repeat(501), isCorrect: true }] }),
      'questions.0.options.0.Una opción no puede tener más de 500 caracteres',
      'questions.0.options.0.An option can’t have more than 500 characters',
    ],
    [
      inQuestion({ options: Array(11).fill(question.options[0]) }),
      'questions.0.Una pregunta admite hasta 10 opciones',
      'questions.0.A question can have up to 10 options',
    ],
    [
      { ...base, questions: Array(101).fill(question) },
      'Un quiz admite hasta 100 preguntas',
      'A quiz can have up to 100 questions',
    ],
    [
      inQuestion({ options: [{ option: 'a' }] }),
      'questions.0.options.0.isCorrect debe ser verdadero o falso',
      'questions.0.options.0.isCorrect must be true or false',
    ],
    [{ ...base, questions: 'x' }, 'questions debe ser una lista', 'questions must be a list'],
    [{ ...base, details: null }, 'details debe ser un texto', 'details must be text'],
  ] as [object, string, string][])('refuses %# in both languages', async (body, es, en) => {
    store.writes.length = 0;
    const inSpanish = await call('POST', '', body);
    expect(inSpanish.status).toBe(400);
    expect(inSpanish.body.message).toContain(es);
    expect((await call('POST', '', body, { language: 'en' })).body.message).toContain(en);
    expect(store.writes).toEqual([]);
  });

  it('refuses nulls and a list that holds something else when saving', async () => {
    store.seed({ id: 'q-patch' });
    for (const body of [{ title: null }, { courseId: null }, { questions: null }, { questions: [null] }, { questions: [1] }]) {
      expect([body, (await call('PATCH', '/q-patch', body)).status]).toEqual([body, 400]);
    }
    expect(await call('PATCH', '/q-patch', { title: 'Sí' })).toMatchObject({ status: 200, body: { title: 'Sí' } });
  });

  it('copies a quiz', async () => {
    const source = await call('POST', '', { title: 'Original', courseId: 'C1', questions: [question] });
    const made = await call('POST', `/${source.body.id}/copy`, { title: '  Copia  ', courseId: 'C1' });
    expect(made).toMatchObject({ status: 201, body: { title: 'Copia', state: 'DRAFT' } });
    expect(made.body.id).not.toBe(source.body.id);
    expect(made.body.questions[0]).toMatchObject({ question: question.question, points: 1 });
    expect(await call('POST', '/none/copy', { title: 'x', courseId: 'C1' })).toMatchObject({ status: 404 });
    expect(await call('POST', `/${source.body.id}/copy`, { title: 'x', courseId: 'C9' })).toMatchObject({ status: 404 });
  });

  it.each([
    [{ courseId: 'C1' }, 'El título debe tener entre 1 y 200 caracteres', 'The title must have between 1 and 200 characters'],
    [{ title: '  ', courseId: 'C1' }, 'El título debe tener entre 1 y 200 caracteres', 'The title must have between 1 and 200 characters'],
    [{ title: 'a'.repeat(201), courseId: 'C1' }, 'El título debe tener entre 1 y 200 caracteres', 'The title must have between 1 and 200 characters'],
    [{ title: 'Q' }, 'Elige el curso del quiz', 'Choose the quiz’s course'],
    [{ title: 'Q', courseId: '' }, 'Elige el curso del quiz', 'Choose the quiz’s course'],
  ])('refuses to copy with %# in both languages', async (body, es, en) => {
    store.writes.length = 0;
    const inSpanish = await call('POST', '/x/copy', body);
    expect(inSpanish.status).toBe(400);
    expect(inSpanish.body.message).toContain(es);
    expect((await call('POST', '/x/copy', body, { language: 'en' })).body.message).toContain(en);
    expect(store.writes).toEqual([]);
  });

  it('takes the largest quiz that can be written, over 100 KB', async () => {
    const questions = Array.from({ length: 100 }, (_, i) => ({
      ...question,
      question: `<p>${`Pregunta ${i} con <strong>formato</strong>. `.repeat(20)}</p>`,
      options: Array.from({ length: 10 }, (_, n) => ({ option: 'ñ'.repeat(498) + n, isCorrect: n === 0 })),
    }));
    const body = { ...base, questions };
    expect(Buffer.byteLength(JSON.stringify(body))).toBeGreaterThan(1_000_000);

    const created = await call('POST', '', body);
    expect(created.status).toBe(201);
    expect(created.body.questions).toHaveLength(100);
    expect((await call('PATCH', `/${created.body.id}`, { questions: created.body.questions })).status).toBe(200);
    expect((await call('POST', '', { ...base, details: 'a'.repeat(2_100_000) })).status).toBe(413);
  });

  describe('schedules (ACA-004-S03)', () => {
    const times = { classGroupIds: ['GA', 'GB'], opensAt: '2099-01-12T08:00', closesAt: '2099-01-12T09:00' };
    const make = async (change: object = {}) =>
      (await call('POST', '', { ...base, questions: [question], ...change })).body.id as string;

    it('schedules, filters by state and removes', async () => {
      const id = await make({ title: 'Programado', timeLimitMinutes: 20 });
      const made = await call('PUT', `/${id}/schedules`, times);
      expect(made).toMatchObject({
        status: 200,
        body: {
          state: 'SCHEDULED',
          timezone: 'America/Panama',
          timeLimitMinutes: 20,
          groups: [
            { id: 'GA', name: '7° A', schedule: { opensAt: '2099-01-12T13:00:00.000Z', state: 'SCHEDULED' } },
            { id: 'GB', name: '7° B', schedule: { closesAt: '2099-01-12T14:00:00.000Z', started: false } },
          ],
        },
      });
      expect((await call('GET', '?state=SCHEDULED&search=Programado')).body.data).toMatchObject([
        { id, state: 'SCHEDULED' },
      ]);
      expect((await call('GET', '?state=OPEN&search=Programado')).body.data).toEqual([]);
      expect((await call('GET', '?state=PUBLISHED')).body.data).toEqual([]);
      expect((await call('GET', '?state=ARCHIVED')).status).toBe(400);
      expect(await call('DELETE', `/${id}/schedules/GA`)).toMatchObject({ status: 200 });
      expect((await call('DELETE', `/${id}/schedules/GA`, undefined, { language: 'en' })).body.message).toBe(
        'This group has no schedule for this quiz',
      );
    });

    it('tells the group’s student of a schedule, and takes it back with it', async () => {
      const id = await make();
      const told = () => store.rows().notifications.filter((n) => n.link.startsWith(`/quizzes/${id}/`));

      await call('PUT', `/${id}/schedules`, times);
      expect(told().map((n) => [n.type, n.recipientId])).toEqual([
        ['QUIZ_SCHEDULED', 'u-student'],
        ['QUIZ_SCHEDULED', 'u-student-b'],
      ]);
      await call('DELETE', `/${id}/schedules/GA`);
      expect(told().map((n) => n.recipientId)).toEqual(['u-student-b']);
      await call('DELETE', `/${id}`);
      expect(told()).toEqual([]);
    });

    it('refuses another teacher and another organization’s group', async () => {
      const id = await make();
      expect(await call('PUT', `/${id}/schedules`, times, { user: 'u-beto' })).toMatchObject({
        status: 404,
        body: { message: 'Quiz no encontrado' },
      });
      for (const group of ['GZ', 'GX', 'none']) {
        expect(await call('PUT', `/${id}/schedules`, { ...times, classGroupIds: [group] })).toMatchObject({
          status: 400,
          body: { message: 'Un grupo elegido no es de este curso' },
        });
      }
    });

    it('lists what an incomplete quiz needs, in the caller’s language', async () => {
      const id = await make({ questions: [] });
      expect(await call('PUT', `/${id}/schedules`, times, { language: 'en' })).toMatchObject({
        status: 400,
        body: { message: 'Complete the quiz before scheduling it', issues: [{ code: 'NO_QUESTIONS' }] },
      });
    });

    const groups = ['Elige entre 1 y 100 grupos, sin repetir', 'Choose between 1 and 100 groups, without repeating any'];
    it.each([
      [{ classGroupIds: [] }, ...groups],
      [{ classGroupIds: ['GA', 'GA'] }, ...groups],
      [{ classGroupIds: Array.from({ length: 101 }, (_, i) => `g${i}`) }, ...groups],
      [{ classGroupIds: 'GA' }, ...groups],
      [{ classGroupIds: [1] }, ...groups],
      [{ opensAt: 5 }, 'opensAt debe ser un texto', 'opensAt must be text'],
      [{ closesAt: undefined }, 'closesAt debe ser un texto', 'closesAt must be text'],
    ] as [object, string, string][])('refuses body %# in both languages', async (change, es, en) => {
      const inSpanish = await call('PUT', '/x/schedules', { ...times, ...change });
      expect(inSpanish.status).toBe(400);
      expect(inSpanish.body.message).toContain(es);
      expect((await call('PUT', '/x/schedules', { ...times, ...change }, { language: 'en' })).body.message).toContain(en);
    });

    it.each([0, 601, 1.5, '30'])('refuses %p as a time limit, on create and on save', async (timeLimitMinutes) => {
      const id = await make();
      for (const [method, path] of [['POST', ''], ['PATCH', `/${id}`]]) {
        const refused = await call(method, path, { ...base, timeLimitMinutes });
        expect(refused.status).toBe(400);
        expect(refused.body.message).toContain('El tiempo límite va de 1 a 600 minutos, sin decimales');
      }
    });
  });

  describe('results (ACA-004-S05)', () => {
    const NOT_FOUND = { status: 404, body: { message: 'Quiz not found' } };
    let id: string;

    beforeAll(async () => {
      const written = { type: 'TEXT', question: '<p>a</p>', points: 2 };
      const created = await call('POST', '', { ...base, title: 'Resultados', questions: [question, written] });
      id = created.body.id;
      store.seedSchedule({
        quizId: id,
        classGroupId: 'GA',
        opensAt: new Date('2020-01-01T00:00:00Z'),
        closesAt: new Date('2020-01-02T00:00:00Z'),
      });
      store.seedAttempt({ quizId: id, submittedAt: new Date('2020-01-01T12:00:00Z'), deadlineAt: new Date('2020-01-02T00:00:00Z') });
    });

    it('reads a group’s results and one attempt', async () => {
      expect(await call('GET', `/${id}/results`)).toMatchObject({
        status: 200,
        body: { classGroupId: 'GA', hasWritten: true, totalPoints: 3, totals: { handedIn: 1 }, average: 0 },
      });
      const { students } = (await call('GET', `/${id}/results?classGroupId=GA`)).body;
      expect(await call('GET', `/${id}/attempts/${students[0].attemptId}`)).toMatchObject({
        status: 200,
        body: { score: 0, questions: [{ options: [{ isCorrect: true }, { isCorrect: false }] }, { answered: false }] },
      });
      expect((await call('GET', `/${id}/results?classGroupId=GB`)).status).toBe(404);
    });

    it('publishes, refuses taking it back to a teacher and locks the times', async () => {
      expect(await call('POST', `/${id}/schedules/GA/publish`)).toMatchObject({
        status: 200,
        body: { publish: { published: true } },
      });
      const path = `/${id}/schedules/GA/publish`;
      expect(await call('DELETE', path)).toMatchObject({
        status: 403,
        body: { message: 'Solo un administrador puede retirar los resultados publicados' },
      });
      expect((await call('DELETE', path, undefined, { language: 'en' })).body.message).toBe(
        'Only an administrator can take back published results',
      );
      const times = { classGroupIds: ['GA'], opensAt: '2027-01-12T08:00', closesAt: '2099-01-12T09:00' };
      expect(await call('PUT', `/${id}/schedules`, times, { language: 'en' })).toMatchObject({
        status: 409,
        body: { message: 'This group’s results are published, so you can’t change its times' },
      });
      expect(await call('DELETE', `/${id}/schedules/GA`, undefined, { language: 'en' })).toMatchObject({
        status: 409,
        body: { message: 'This group’s results are published, so you can’t remove its schedule' },
      });
      expect((await call('GET', '?state=PUBLISHED&search=Resultados')).body.data).toMatchObject([{ id }]);
    });

    it('finds no quiz for another teacher', async () => {
      for (const [method, path] of [
        ['GET', 'results'],
        ['GET', 'attempts/x'],
        ['POST', 'schedules/GA/publish'],
        ['DELETE', 'schedules/GA/publish'],
      ]) {
        expect(await call(method, `/${id}/${path}`, undefined, { user: 'u-beto', language: 'en' })).toMatchObject(NOT_FOUND);
      }
    });

    it('saves the choice of showing the right answers, and only a yes or no', async () => {
      expect((await call('PATCH', `/${id}`, { showAnswers: false })).body.showAnswers).toBe(false);
      expect((await call('PATCH', `/${id}`, { showAnswers: 'no' })).status).toBe(400);
      expect((await call('PATCH', `/${id}`, { showAnswers: null })).status).toBe(400);
    });
  });

  describe('grading (ACA-004-S06)', () => {
    /** `/v1/quiz-answers` hangs beside the quizzes. */
    const patch = (id: string, body: object, options?: { user?: string; language?: string }) =>
      call('PATCH', `/../quiz-answers/${id}`, body, options);
    const toGrade = () => call('GET', '/graded/to-grade?classGroupId=GA&questionId=gt');
    const key = (path: string, body: object, user?: string) =>
      call(path.endsWith('preview') ? 'POST' : 'PUT', `/graded/questions/gs/${path}`, body, { user });

    beforeAll(() => {
      const handedIn = new Date('2027-01-10T14:00:00Z');
      store.seed({ id: 'graded' });
      store.seedQuestion({ id: 'gt', quizId: 'graded', type: 'TEXT', question: '<p>a</p>', points: 2, position: 0 });
      store.seedQuestion(
        { id: 'gs', quizId: 'graded', type: 'SINGLE_CHOICE', question: '<p>b</p>', points: 1, position: 1 },
        [
          { id: 'gs-a', option: 'a', isCorrect: true, position: 0 },
          { id: 'gs-b', option: 'b', isCorrect: false, position: 1 },
        ],
      );
      store.seedSchedule({ quizId: 'graded', classGroupId: 'GA', opensAt: handedIn, closesAt: handedIn });
      store.seedAttempt({ id: 'ga', quizId: 'graded', submittedAt: handedIn, gradedAt: handedIn });
      store.rows().answers.push(
        { id: 'written', attemptId: 'ga', questionId: 'gt', text: 'porque sí', optionIds: [], points: null },
        { id: 'closed', attemptId: 'ga', questionId: 'gs', text: null, optionIds: ['gs-b'], points: 0 },
      );
    });

    it('refuses to grade what wasn’t answered, in both languages', async () => {
      store.rows().answers.push({ id: 'blank', attemptId: 'ga', questionId: 'gt', text: ' ', optionIds: [], points: 0 });
      const body = { points: 1, version: 'x' };
      expect(await patch('blank', body)).toMatchObject({
        status: 409,
        body: { message: 'El estudiante no respondió esta pregunta' },
      });
      expect((await patch('blank', body, { language: 'en' })).body.message).toBe(
        'The student didn’t answer this question',
      );
      store.rows().answers.pop();
    });

    it('lists, grades and corrects the key', async () => {
      const listed = await toGrade();
      expect(listed).toMatchObject({ status: 200, body: { leftToGrade: 1, answers: [{ id: 'written' }] } });
      const { version } = listed.body.answers[0];
      const graded = await patch('written', { points: 1.5, comment: ' Bien ', version });
      expect(graded).toMatchObject({
        status: 200,
        body: { points: 1.5, comment: 'Bien', score: 1.5, gradedBy: 'Ana Ríos', leftToGrade: { question: 0, group: 0 } },
      });
      expect(await patch('written', { points: 2, version }, { language: 'en' })).toMatchObject({
        status: 409,
        body: { code: 'QUIZ_ANSWER_CHANGED', message: expect.stringContaining('This answer changed') },
      });
      expect(await key('key/preview', { correctOptionIds: ['gs-b'] })).toMatchObject({
        status: 200,
        body: { changed: 1, up: 1, down: 0, keptByHand: 0, reasonRequired: false },
      });
      expect(await key('key', { correctOptionIds: ['gs-b'] })).toMatchObject({ status: 200, body: { changed: 1 } });
      expect((await call('GET', '/graded/attempts/ga')).body).toMatchObject({
        score: 2.5,
        reasonRequired: false,
        questions: [{ answerId: 'written', history: [{ previous: null, points: 1.5 }] }, { history: [{ points: 1 }] }],
      });
    });

    it.each([
      [{ points: '1' }, 'Los puntos deben ser un número', 'Points must be a number'],
      [{}, 'Los puntos deben ser un número', 'Points must be a number'],
      [
        { points: 2.5 },
        'Los puntos van de 0 a 2, con un decimal como máximo',
        'Points go from 0 to 2, with one decimal at most',
      ],
      [
        { points: 1, comment: 'a'.repeat(1001) },
        'El comentario no puede tener más de 1000 caracteres',
        'The comment can’t have more than 1000 characters',
      ],
    ] as [object, string, string][])('refuses the grade %# in both languages', async (body, es, en) => {
      const version = (await toGrade()).body.answers[0].version;
      const inSpanish = await patch('written', { version, ...body });
      expect(inSpanish.status).toBe(400);
      expect(inSpanish.body.message).toContain(es);
      expect((await patch('written', { version, ...body }, { language: 'en' })).body.message).toContain(en);
    });

    it('takes a comment of 1000 characters once trimmed, and refuses a grade without its version', async () => {
      const { version } = (await toGrade()).body.answers[0];
      expect((await patch('written', { points: 1.5, comment: ` ${'a'.repeat(1000)} `, version })).status).toBe(200);
      expect((await patch('written', { points: 1.5 })).status).toBe(400);
    });

    it('is refused to a student, and finds nothing for another teacher', async () => {
      const body = { points: 0, version: 'x', correctOptionIds: ['gs-a'] };
      expect((await patch('written', body, { user: 'u-student' })).status).toBe(403);
      const another = { user: 'u-beto' };
      for (const response of [
        await patch('written', body, another),
        await call('GET', '/graded/to-grade', undefined, another),
        await key('key/preview', body, 'u-beto'),
        await key('key', body, 'u-beto'),
      ]) {
        expect(response).toMatchObject({ status: 404, body: { message: 'Quiz no encontrado' } });
      }
    });
  });

  describe('more time or another chance (ACA-004-S09) @FR-ACA-004.22', () => {
    const body = {
      classGroupId: 'GA',
      studentId: 's-sara',
      number: 1,
      closesAt: '2098-01-12T09:00',
      extraMinutes: 0,
      reason: '  Estaba enferma  ',
    };
    const give = (change: object = {}, options?: { user?: string; language?: string }) =>
      call('POST', '/ext/extensions', { ...body, ...change }, options);

    beforeAll(() => {
      const past = new Date('2020-01-10T14:00:00Z');
      store.seed({ id: 'ext' });
      store.seedQuestion({ id: 'ext-q', quizId: 'ext', type: 'TEXT', question: '<p>a</p>', points: 2, position: 0 });
      store.seedSchedule({ quizId: 'ext', classGroupId: 'GA', opensAt: past, closesAt: past });
    });

    it('gives it, answers with the group’s results and takes it back', async () => {
      const given = await give();
      expect(given).toMatchObject({ status: 200, body: { classGroupId: 'GA', rightAnswersOut: false } });
      const sara = given.body.students.find((s: { studentId: string }) => s.studentId === 's-sara');
      expect(sara.extension).toMatchObject({ reason: 'Estaba enferma', closesAt: '2098-01-12T14:00:00.000Z' });

      const taken = await call('DELETE', `/ext/extensions/${sara.extension.id}`);
      expect(taken).toMatchObject({ status: 200, body: { classGroupId: 'GA' } });
      expect(store.rows().extensions).toEqual([]);
    });

    it('finds nothing for another teacher or another organization’s ids, and is refused to a student', async () => {
      const notFound = { status: 404, body: { message: 'Quiz no encontrado' } };
      expect(await give({}, { user: 'u-beto' })).toMatchObject(notFound);
      expect(await call('DELETE', '/ext/extensions/x', undefined, { user: 'u-beto' })).toMatchObject(notFound);
      expect((await give({}, { user: 'u-student' })).status).toBe(403);
      expect(await give({ studentId: 's-nora' })).toMatchObject({
        status: 404,
        body: { message: 'Este estudiante no está en este grupo' },
      });
      expect((await give({ classGroupId: 'GZ' })).status).toBe(404);
      expect(await call('DELETE', '/ext/extensions/none', undefined, { language: 'en' })).toMatchObject({
        status: 404,
        body: { message: 'This extra time no longer exists' },
      });
      expect(store.rows().extensions).toEqual([]);
    });

    it('says with its code that what the teacher saw is old', async () => {
      expect(await give({ number: 2 }, { language: 'en' })).toMatchObject({
        status: 409,
        body: { code: 'QUIZ_EXTENSION_CHANGED', message: 'The student started or handed in meanwhile. Check before saving' },
      });
    });

    const minutes = ['Los minutos extra van de 0 a 600, sin decimales', 'Extra minutes go from 0 to 600 whole minutes'];
    const reason = ['Escribe el motivo, entre 3 y 300 caracteres', 'Give the reason, between 3 and 300 characters'];
    const number = ['El número de intento no es válido', 'The attempt number isn’t valid'];
    it.each([
      [{ extraMinutes: -1 }, ...minutes],
      [{ extraMinutes: 601 }, ...minutes],
      [{ extraMinutes: 1.5 }, ...minutes],
      [{ extraMinutes: undefined }, ...minutes],
      [{ reason: '  ab  ' }, ...reason],
      [{ reason: 'a'.repeat(301) }, ...reason],
      [{ reason: null }, ...reason],
      [{ number: 0 }, ...number],
      [{ number: '1' }, ...number],
      [{ closesAt: undefined }, 'closesAt debe ser un texto', 'closesAt must be text'],
    ] as [object, string, string][])('refuses the extension %# in both languages', async (change, es, en) => {
      const inSpanish = await give(change);
      expect(inSpanish.status).toBe(400);
      expect(inSpanish.body.message).toContain(es);
      expect((await give(change, { language: 'en' })).body.message).toContain(en);
      expect(store.rows().extensions).toEqual([]);
    });
  });

  describe('sharing a quiz with the school (ACA-004-S10) @FR-ACA-004.24', () => {
    const asCarla = { user: 'u-carla' };
    const notFound = { status: 404, body: { message: 'Quiz no encontrado' } };

    beforeAll(() => {
      // A colleague of Ana at her school.
      store.rows().courses.push({
        id: 'C4',
        name: 'Arte 7',
        organizationId: 'org-1',
        schoolId: 'SCH1',
        teacherId: 't-carla',
        studyPlanId: 'P1',
      });
      const past = new Date('2020-01-10T14:00:00Z');
      store.seed({ id: 'shared-q', title: 'Compartible', sharedAt: new Date('2027-01-02T12:00:00Z') });
      store.seedQuestion({ id: 'sq', quizId: 'shared-q', type: 'TEXT', question: '<p>a</p>', points: 2, position: 0 });
      store.seedSchedule({ quizId: 'shared-q', classGroupId: 'GA', opensAt: past, closesAt: past });
      store.seedAttempt({ id: 'shared-at', quizId: 'shared-q', submittedAt: past });
      store.rows().answers.push({
        id: 'shared-an',
        attemptId: 'shared-at',
        questionId: 'sq',
        text: 'x',
        optionIds: [],
        points: null,
      });
    });

    it('lists and reads it with no more than a colleague may see', async () => {
      const list = await call('GET', '/shared?search=compartible&schoolId=SCH1', undefined, asCarla);
      expect(list).toMatchObject({ status: 200, body: { meta: { total: 1 } } });
      expect(Object.keys(list.body.data[0]).sort()).toEqual(
        ['course', 'id', 'questionCount', 'sharedAt', 'teacher', 'title', 'totalPoints'],
      );
      const read = await call('GET', '/shared/shared-q', undefined, asCarla);
      expect(read.status).toBe(200);
      expect(Object.keys(read.body).sort()).toEqual(
        ['course', 'details', 'id', 'oneAtATime', 'questions', 'sharedAt', 'teacher', 'timeLimitMinutes', 'title'],
      );
    });

    it('answers 404 to a colleague on every other request about it', async () => {
      const version = 'x';
      const requests: [string, string, object?][] = [
        ['GET', '/shared-q'],
        ['PATCH', '/shared-q', { title: 'Mío', shared: false }],
        ['DELETE', '/shared-q'],
        ['PUT', '/shared-q/schedules', { classGroupIds: ['GA'], opensAt: '2098-01-12T08:00', closesAt: '2098-01-12T09:00' }],
        ['DELETE', '/shared-q/schedules/GA'],
        ['GET', '/shared-q/results'],
        ['GET', '/shared-q/attempts/shared-at'],
        ['GET', '/shared-q/to-grade'],
        ['POST', '/shared-q/questions/sq/key/preview', { correctOptionIds: [] }],
        ['PUT', '/shared-q/questions/sq/key', { correctOptionIds: [] }],
        ['POST', '/shared-q/schedules/GA/publish'],
        ['DELETE', '/shared-q/schedules/GA/publish'],
        [
          'POST',
          '/shared-q/extensions',
          { classGroupId: 'GA', studentId: 's-sara', number: 2, closesAt: null, extraMinutes: 5, reason: 'Faltó' },
        ],
        ['DELETE', '/shared-q/extensions/x'],
        ['GET', '/shared-q/gradebook'],
        ['PATCH', '/shared-q/gradebook', { counts: false }],
        ['POST', '/shared-q/gradebook', { cells: [{ studentId: 's-sara', grade: 5, version: null }] }],
      ];
      const before = JSON.stringify(store.rows());
      for (const [method, path, body] of requests) {
        expect([method, path, await call(method, path, body, asCarla)]).toMatchObject([method, path, notFound]);
      }
      const graded = await fetch(`${baseUrl}/v1/quiz-answers/shared-an`, {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${jwt.sign({ userId: 'u-carla' }, 'test-secret')}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ points: 1, version }),
      });
      expect(graded.status).toBe(404);
      expect(JSON.stringify(store.rows())).toBe(before);
    });

    it('is refused to a student and a guardian, on the list, the quiz and a copy', async () => {
      for (const user of ['u-student', 'u-guardian']) {
        expect((await call('GET', '/shared', undefined, { user })).status).toBe(403);
        expect((await call('GET', '/shared/shared-q', undefined, { user })).status).toBe(403);
        expect((await call('POST', '/shared-q/copy', { title: 'x', courseId: 'C4' }, { user })).status).toBe(403);
      }
    });

    it('is copied by a colleague, and gone once its teacher stops sharing it', async () => {
      const made = await call('POST', '/shared-q/copy', { title: 'Copia', courseId: 'C4' }, asCarla);
      expect(made).toMatchObject({ status: 201, body: { shared: false, course: { id: 'C4' } } });

      expect(await call('PATCH', '/shared-q', { shared: false })).toMatchObject({ status: 200, body: { shared: false } });
      expect(await call('GET', '/shared/shared-q', undefined, asCarla)).toMatchObject(notFound);
      expect(await call('POST', '/shared-q/copy', { title: 'x', courseId: 'C4' }, asCarla)).toMatchObject(notFound);
      expect(await call('GET', `/${made.body.id}`, undefined, asCarla)).toMatchObject({ status: 200 });
    });

    it('takes only a yes or no', async () => {
      for (const shared of [null, 'true', 1]) {
        expect([shared, (await call('PATCH', '/shared-q', { shared })).status]).toEqual([shared, 400]);
      }
    });
  });
});
