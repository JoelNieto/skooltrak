import { ApiExceptionFilter, AuthModule } from '@/auth';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
// Deep import on purpose: the `@/auth` barrel does not export the service being replaced.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService as AuthPrismaService } from '../../../../../libs/auth/src/lib/prisma.service';
import { AssignmentSubmissionsController } from '../assignment-submissions/assignment-submissions.controller';
import { AssignmentSubmissionsService } from '../assignment-submissions/assignment-submissions.service';
import { AttendanceController } from '../attendance/attendance.controller';
import { AttendanceService } from '../attendance/attendance.service';
import { GradeAccessService } from '../grades/grade-access.service';
import { PrismaService } from '../prisma.service';
import { QuizGradebookService } from '../quizzes/quiz-gradebook.service';
import { QuizGradingService } from '../quizzes/quiz-grading.service';
import { QuizExtensionsService } from '../quizzes/quiz-extensions.service';
import { QuizResultsService } from '../quizzes/quiz-results.service';
import { QuizzesController } from '../quizzes/quizzes.controller';
import { QuizzesService } from '../quizzes/quizzes.service';
import { StudentsService } from '../students/students.service';
import { AssignmentAccessService } from './assignment-access.service';
import { AssignmentMentionsService } from './assignment-mentions';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';

jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../students/students.service', () => ({ StudentsService: class {} }));
jest.mock('./assignments.service', () => ({ AssignmentsService: class {} }));
jest.mock('./assignment-mentions', () => ({ AssignmentMentionsService: class {} }));
jest.mock('../notifications/parent-notifications', () => ({}));

const authPrisma = {
  user: {
    findUnique: async () => ({
      id: 'u-student',
      organizationId: 'org-1',
      language: null,
      banned: false,
      banExpires: null,
      role: {
        name: 'STUDENT',
        permissions: ['VIEW_ASSIGNMENTS', 'SUBMIT_ASSIGNMENTS', 'MANAGE_QUIZZES', 'VIEW_ATTENDANCE'].map(
          (descriptiveId) => ({
            descriptiveId,
          }),
        ),
      },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

/** A student of org-1, enrolled in no course. `a-hidden` and `MAT-1` exist but are not theirs to read. */
const hidden = { id: 'a-hidden', courseId: 'c-other', schoolId: 's-1' };
const prisma = {
  school: { findUnique: async () => null },
  course: { findUnique: async () => ({ id: 'c-other', organizationId: 'org-1', schoolId: 's-1', teacherId: null }) },
  assignment: {
    findUnique: async ({ where }: { where: { id: string } }) => (where.id === hidden.id ? hidden : null),
    findMany: async ({ where }: { where: { key: string } }) => (where.key === 'MAT-1' ? [hidden] : []),
    findFirst: async ({ where }: { where: { id: string } }) =>
      where.id === hidden.id ? { ...hidden, course: { enrollments: [] } } : null,
  },
  student: {
    findFirst: async () => ({ id: 'st-1' }),
    findMany: async () => [],
    findUnique: async () => null,
  },
  /** The student is nobody's teacher, so no quiz answers them, whether or not it exists. */
  teacher: { findFirst: async () => null },
  quiz: { findFirst: async () => null },
  assignmentSubmission: { findFirst: async () => null },
  file: {
    findFirst: async ({ where }: { where: { id: string } }) =>
      where.id === 'f-mine' ? { id: 'f-mine', name: 'a.pdf', storageKey: 'k', ownerId: 'u-student' } : null,
  },
  user: { findUnique: async () => ({ role: { name: 'STUDENT' } }) },
};

describe('refusals of student work in the reader’s language (LOC-001-S10)', () => {
  let app: INestApplication;
  let baseUrl: string;

  const call = async (path: string, language?: string, init: { method?: string; body?: object } = {}) => {
    const response = await fetch(`${baseUrl}/v1/${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: 'u-student' }, 'test-secret')}`,
        'content-type': 'application/json',
        ...(language && { 'accept-language': language }),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    const text = await response.text();
    return { status: response.status, text, body: JSON.parse(text) };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [AssignmentsController, AssignmentSubmissionsController, QuizzesController, AttendanceController],
      providers: [
        AssignmentAccessService,
        AssignmentSubmissionsService,
        AttendanceService,
        { provide: AssignmentsService, useValue: {} },
        { provide: AssignmentMentionsService, useValue: {} },
        QuizzesService,
        QuizResultsService,
        QuizExtensionsService,
        QuizGradingService,
        QuizGradebookService,
        GradeAccessService,
        { provide: StudentsService, useValue: {} },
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
    jest.restoreAllMocks();
  });

  const upload = { method: 'POST', body: { assignmentId: 'a-hidden', fileName: 'a.pdf', mimeType: 'application/pdf' } };

  it.each([
    [
      'assignments/a-hidden',
      403,
      'No tienes acceso a estas asignaciones',
      'You don’t have access to these assignments',
    ],
    ['assignments/a-none', 404, 'Asignación no encontrada', 'Assignment not found'],
    ['quizzes/q-other', 404, 'Quiz no encontrado', 'Quiz not found'],
    ['quizzes/q-none', 404, 'Quiz no encontrado', 'Quiz not found'],
    [
      'attendance/records/by-student/st-other',
      403,
      'No puedes ver la asistencia de este estudiante',
      'You can’t view this student’s attendance',
    ],
    [
      'assignment-submissions/by-assignment/a-hidden',
      403,
      'Solo docentes y administradores pueden ver todas las entregas',
      'Only teachers and administrators can view all submissions',
    ],
    ['assignment-submissions/download-url/f-none', 404, 'Archivo no encontrado', 'File not found'],
  ])('@FR-LOC-001.9 refuses %s with the same status in both languages', async (path, status, es, en) => {
    expect(await call(path)).toMatchObject({ status, body: { statusCode: status, message: es } });
    expect(await call(path, 'es')).toMatchObject({ status, body: { message: es } });
    expect(await call(path, 'en')).toMatchObject({ status, body: { statusCode: status, message: en } });
  });

  it.each(['es', 'en'])('answers a key the reader may not see exactly as a missing one, in %s', async (language) => {
    const forbidden = await call('assignments/by-key/MAT-1', language);
    const missing = await call('assignments/by-key/MAT-2', language);

    expect(forbidden.status).toBe(404);
    expect(forbidden).toEqual(missing);
  });

  it.each(['es', 'en'])(
    'answers a submission or an upload that is not theirs like a missing one, in %s',
    async (language) => {
      const other = await call('assignment-submissions/upload-url', language, {
        method: 'POST',
        body: { ...upload.body, assignmentId: 'a-none' },
      });

      expect(other.status).toBe(404);
      expect(other.body.message).toBe(
        language === 'es'
          ? 'La asignación no existe o no se entrega en línea'
          : 'The assignment doesn’t exist or isn’t handed in online',
      );
    },
  );

  it('says why a hand-in is refused', async () => {
    expect(await call('assignment-submissions/upload-url', 'en', upload)).toMatchObject({
      status: 403,
      body: { message: 'You’re not enrolled in this course' },
    });
    expect((await call('assignment-submissions/upload-url', 'es', upload)).body.message).toBe(
      'No tienes matrícula en este curso',
    );
  });

  it('keeps the detail of a missing storage setting in the log', async () => {
    const path = 'assignment-submissions/download-url/f-mine';

    expect(await call(path, 'es')).toMatchObject({
      status: 403,
      body: { message: 'No se pueden recibir archivos en este momento' },
    });
    expect((await call(path, 'en')).text).not.toContain('CLOUDFLARE');
    expect((await call(path, 'en')).body.message).toBe('Files can’t be received right now');
    expect(Logger.prototype.error).toHaveBeenCalledWith('Missing configuration: CLOUDFLARE_R2_ENDPOINT');
  });
});
