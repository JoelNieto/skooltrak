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
import { AssignmentMentionsService } from '../assignments/assignment-mentions';
import { PrismaService } from '../prisma.service';
import { ChannelsService } from './channels.service';
import { CommunicationController } from './communication.controller';
import { DirectService } from './direct.service';
import { InboxCategoriesService } from './inbox-categories.service';
import { InboxController } from './inbox.controller';
import { InboxService } from './inbox.service';

jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../assignments/assignment-mentions', () => ({ AssignmentMentionsService: class {} }));

const ROLES: Record<string, string> = { 'u-admin': 'ORG_ADMIN', 'u-teacher': 'TEACHER', 'u-parent': 'PARENT' };

const authPrisma = {
  user: {
    findUnique: async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      organizationId: 'org-1',
      language: null,
      banned: false,
      banExpires: null,
      role: { name: ROLES[where.id], permissions: Object.values(Perm).map((descriptiveId) => ({ descriptiveId })) },
    }),
  },
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
};

const person = (id: string, name: string) => ({ id, name, firstName: '', lastName: '' });
const student = {
  id: 'st-1',
  firstName: 'Sofía',
  fatherName: 'Herrera',
  schoolId: 's-1',
  school: { name: 'Colegio San José' },
  classGroup: { name: '6.° A', teacherId: 'T1' },
};
const base = {
  organizationId: 'org-1',
  parentUserId: 'u-parent',
  parentUser: person('u-parent', 'Paula Herrera'),
  student,
  studentId: 'st-1',
  subject: null,
  assigneeUserId: null,
  category: null,
  lastMessageAt: new Date('2026-12-01T00:00:00Z'),
  messages: [],
};
const withTeacher = {
  ...base,
  id: 'D1',
  kind: 'TEACHER',
  status: 'OPEN',
  staffUserId: 'u-teacher',
  staffUser: person('u-teacher', 'Luis Pérez'),
  school: null,
};
const withSchool = {
  ...base,
  id: 'I1',
  kind: 'SCHOOL_INBOX',
  status: 'OPEN',
  staffUserId: null,
  staffUser: null,
  school: { id: 's-1', name: 'Colegio San José', logo: null, primaryColor: null },
};

const prisma = {
  organization: { findUnique: async () => ({ defaultLanguage: 'es' }) },
  channel: { findUnique: async () => null, findFirst: async () => null },
  directConversation: {
    findMany: async ({ where }: { where: { OR: Array<{ staffUserId?: string }> } }) =>
      where.OR[0].staffUserId === 'u-teacher' ? [withTeacher] : [withTeacher, withSchool],
    findFirst: async () => null,
  },
  directMessage: { count: async () => 0 },
  directConversationReport: {
    findMany: async () => [
      {
        id: 'R1',
        conversationId: 'I1',
        reason: 'Tono inapropiado',
        createdAt: new Date('2026-12-01T00:00:00Z'),
        resolvedAt: null,
        resolvedBy: null,
        resolution: null,
        reportedBy: person('u-parent', 'Paula Herrera'),
        conversation: withSchool,
      },
    ],
  },
  teacher: {
    findFirst: async () => ({ id: 'T1' }),
    findMany: async () => [{ id: 'T1', userId: 'u-teacher', organizationId: 'org-1' }],
  },
  course: { findMany: async () => [{ name: 'Ciencias', teacherId: 'T1', enrollments: [{ studentId: 'st-1' }] }] },
};

describe('communication in the reader’s language (LOC-001-S12)', () => {
  let app: INestApplication;
  let baseUrl: string;

  const call = async (user: string, path: string, language?: string, init: { method?: string; body?: object } = {}) => {
    const response = await fetch(`${baseUrl}/v1/communication/${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${jwt.sign({ userId: user }, 'test-secret')}`,
        'content-type': 'application/json',
        ...(language && { 'accept-language': language }),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    return { status: response.status, vary: response.headers.get('vary'), body: await response.json() };
  };

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true }), AuthModule],
      controllers: [CommunicationController, InboxController],
      providers: [
        ChannelsService,
        DirectService,
        InboxService,
        InboxCategoriesService,
        { provide: AssignmentMentionsService, useValue: {} },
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

  it.each([
    ['u-admin', 'channels/c-none', 404, 'Canal no encontrado', 'Channel not found'],
    ['u-parent', 'direct/d-none', 404, 'Conversación no encontrada', 'Conversation not found'],
    [
      'u-teacher',
      'direct/reports',
      403,
      'Solo los administradores revisan conversaciones reportadas',
      'Only administrators review reported conversations',
    ],
    ['u-admin', 'channels/attention?take=11', 400, 'take debe estar entre 1 y 10', 'take must be between 1 and 10'],
    ['u-admin', 'channels/targets?scope=NONE', 400, 'Nivel inválido', 'Invalid level'],
    ['u-parent', 'direct/teachers', 400, 'Elige a tu acudido', 'Choose your child'],
    ['u-admin', 'inbox/categories', 400, 'Indica la escuela', 'Say which school'],
    [
      'u-teacher',
      'inbox/schools/s-1/categories',
      403,
      'Solo los administradores configuran la bandeja de la escuela',
      'Only administrators set up the school inbox',
    ],
  ])('@FR-LOC-001.9 refuses %s on %s with the same status in both languages', async (user, path, status, es, en) => {
    expect(await call(user, path)).toMatchObject({ status, body: { statusCode: status, message: es } });
    expect(await call(user, path, 'es')).toMatchObject({ status, body: { message: es } });
    expect(await call(user, path, 'en')).toMatchObject({ status, body: { statusCode: status, message: en } });
  });

  it.each([
    [
      'direct/inbox',
      { studentId: '', categoryId: '', subject: 'ab', body: '' },
      ['Elige a tu acudido', 'Elige una categoría', 'El asunto debe tener entre 3 y 120 caracteres', 'El mensaje no puede estar vacío'],
      ['Choose your child', 'Choose a category', 'The subject must be between 3 and 120 characters', 'The message can’t be empty'],
    ],
    [
      'inbox/schools/s-1/invitations',
      { firstName: '', lastName: '', email: 'x' },
      ['Indica el nombre', 'Indica el apellido', 'Indica un correo válido'],
      ['Enter the first name', 'Enter the last name', 'Enter a valid email'],
    ],
    ['inbox/schools/s-1/categories', { name: '' }, ['Indica el nombre'], ['Enter the name']],
    ['direct/D1/report', { reason: '' }, ['Indica el motivo del reporte'], ['Give the reason for the report']],
    ['direct/reports/R1/resolve', { resolution: '' }, ['Indica cómo se resolvió el reporte'], ['Say how the report was resolved']],
    ['channels/c-1/posts/p-1/replies', { body: '' }, ['La respuesta no puede estar vacía'], ['The reply can’t be empty']],
  ])('@FR-LOC-001.9 refuses an incomplete %s in both languages', async (path, body, es, en) => {
    const post = (language?: string) => call('u-admin', path, language, { method: 'POST', body });

    for (const language of [undefined, 'es']) {
      expect(await post(language)).toMatchObject({ status: 400, body: { message: es } });
    }
    expect(await post('en')).toMatchObject({ status: 400, body: { statusCode: 400, message: en } });
  });

  it.each([
    [undefined, 'Acudiente · Colegio San José', 'Consejero/a de 6.° A, Ciencias', 'Personal de la escuela'],
    ['es', 'Acudiente · Colegio San José', 'Consejero/a de 6.° A, Ciencias', 'Personal de la escuela'],
    ['en', 'Guardian · Colegio San José', 'Homeroom teacher of 6.° A, Ciencias', 'School staff'],
  ])('@FR-LOC-001.7 composes the labels of conversations for %s', async (language, guardian, teacher, staff) => {
    const forTeacher = await call('u-teacher', 'direct', language);
    const forParent = await call('u-parent', 'direct', language);

    expect(forTeacher.body[0].counterpartLabel).toBe(guardian);
    expect(forParent.body[0].counterpartLabel).toBe(teacher);
    expect(forParent.body[1].counterpart).toMatchObject({ id: 'school-staff', name: staff });
    expect(forParent.vary).toContain('Accept-Language');
  });

  it.each([
    ['es', 'Personal de la escuela · Colegio San José'],
    ['en', 'School staff · Colegio San José'],
  ])('@BR-LOC-001.8 names the school’s side of a report in %s and leaves the reason as written', async (language, name) => {
    const reports = await call('u-admin', 'direct/reports', language);

    expect(reports.body[0]).toMatchObject({ staff: { id: 'school-staff', name }, reason: 'Tono inapropiado' });
    expect(reports.vary).toContain('Accept-Language');
  });
});
