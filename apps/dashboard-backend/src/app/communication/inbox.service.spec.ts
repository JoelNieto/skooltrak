import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { NO_STUDENTS_DIRECT } from './communication-access';
import { EMPTY_MESSAGE } from './direct.service';
import {
  INBOX_ADMINS_ONLY,
  INBOX_CONVERSATION_NOT_FOUND,
  InboxService,
  NOT_AN_INBOX_USER,
  SCHOOL_NOT_FOUND,
} from './inbox.service';

/**
 * COM-004-S02, staff side of the school inbox. Sofía (u-staff, STAFF) handles school S1 of org-1.
 * Conversation I1 is in S1; I2 is in S2, which Sofía doesn't handle.
 */
const user = (userId: string, role: string, organizationId = 'org-1') => ({ userId, role, organizationId }) as never;
const admin = user('u-admin', 'ORG_ADMIN');
const sofia = user('u-staff', 'STAFF');
const teacher = user('u-teacher', 'TEACHER');
const parent = user('u-parent', 'PARENT');
const student = user('u-student', 'STUDENT');
const foreignAdmin = user('u-admin2', 'ORG_ADMIN', 'org-2');

const person = (id: string) => ({ id, name: id, firstName: id, lastName: '' });
const conversation = (id: string, schoolId: string) => ({
  id,
  kind: 'SCHOOL_INBOX',
  organizationId: 'org-1',
  schoolId,
  subject: 'Certificado de notas',
  parentUserId: 'u-parent',
  lastMessageAt: new Date('2026-12-01T10:00:00Z'),
  parentUser: person('u-parent'),
  student: { id: 'st-1', firstName: 'Ana', fatherName: 'Pérez' },
  school: { id: schoolId, name: schoolId },
  messages: [{ body: '¿Me envían el certificado?', senderId: 'u-parent', createdAt: new Date('2026-12-01T10:00:00Z') }],
});

/** The school ids a `school` where reaches for the caller (admins: every school of org-1). */
function schoolsFor(where: { organizationId?: string; inboxHandlers?: { some: { userId: string } } }): string[] {
  if (where.organizationId !== 'org-1') return [];
  if (!where.inboxHandlers) return ['S1', 'S2'];
  return where.inboxHandlers.some.userId === 'u-staff' ? ['S1'] : [];
}

function setup() {
  const rows = [conversation('I1', 'S1'), conversation('I2', 'S2')];
  const handlers: Array<{ schoolId: string; userId: string }> = [{ schoolId: 'S1', userId: 'u-staff' }];
  const sent: unknown[] = [];
  const visible = (where: { AND: Array<Record<string, unknown>> }) => {
    const access = where.AND.find((w) => 'kind' in w) as {
      organizationId: string;
      school: Parameters<typeof schoolsFor>[0];
    };
    const schools = access.organizationId === 'org-1' ? schoolsFor(access.school) : [];
    const id = (where.AND.find((w) => 'id' in w) as { id?: string } | undefined)?.id;
    const schoolId = (where.AND.find((w) => 'schoolId' in w) as { schoolId?: string } | undefined)?.schoolId;
    return rows.filter(
      (r) => schools.includes(r.schoolId) && (!id || r.id === id) && (!schoolId || r.schoolId === schoolId),
    );
  };
  const prisma = {
    school: {
      findMany: jest.fn(async ({ where }) => schoolsFor(where).map((id) => ({ id, name: id }))),
      count: jest.fn(async ({ where }) =>
        where.organizationId === 'org-1' && ['S1', 'S2'].includes(where.id) ? 1 : 0,
      ),
    },
    directConversation: {
      findMany: jest.fn(async ({ where }) => visible(where)),
      findFirst: jest.fn(async ({ where }) => visible(where)[0] ?? null),
      update: jest.fn(async () => ({})),
    },
    directMessage: {
      findMany: jest.fn(async () => [
        {
          id: 'M2',
          body: 'Se lo enviamos mañana.',
          senderId: 'u-staff',
          sender: person('u-staff'),
          createdAt: new Date('2026-12-01T11:00:00Z'),
        },
        {
          id: 'M1',
          body: '¿Me envían el certificado?',
          senderId: 'u-parent',
          sender: person('u-parent'),
          createdAt: new Date('2026-12-01T10:00:00Z'),
        },
      ]),
      create: jest.fn((args) => args),
    },
    $transaction: jest.fn(async (ops: Array<{ data: unknown }>) => {
      sent.push(ops[0].data);
      return [{ id: 'M3', createdAt: new Date() }, {}];
    }),
    schoolInboxHandler: {
      findMany: jest.fn(async ({ where }) =>
        handlers
          .filter((h) => h.schoolId === where.schoolId)
          .map((h) => ({ user: { ...person(h.userId), email: `${h.userId}@x`, role: { name: 'STAFF' } } })),
      ),
      upsert: jest.fn(async ({ create }) => handlers.push({ schoolId: create.schoolId, userId: create.userId })),
      deleteMany: jest.fn(async ({ where }) => {
        const i = handlers.findIndex((h) => h.schoolId === where.schoolId && h.userId === where.userId);
        if (i >= 0) handlers.splice(i, 1);
      }),
    },
    user: {
      // Eligible: u-staff and u-staff2 (STAFF role, org-1); never admins, teachers or other organizations.
      findMany: jest.fn(async () => [{ ...person('u-staff2'), email: 'u-staff2@x', role: { name: 'STAFF' } }]),
      count: jest.fn(async ({ where }) =>
        ['u-staff', 'u-staff2'].includes(where.id) && where.organizationId === 'org-1' ? 1 : 0,
      ),
    },
  };
  return { service: new InboxService(prisma as never), prisma, handlers, sent };
}

describe('InboxService (COM-004-S02)', () => {
  it('lists only the conversations of the schools the handler handles @FR-COM-004.9 @BR-COM-004.6', async () => {
    const { service } = setup();
    const list = await service.list(sofia);
    expect(list.map((c) => c.id)).toEqual(['I1']);
    expect(list[0]).toMatchObject({
      school: { id: 'S1' },
      parent: { id: 'u-parent' },
      student: { name: 'Ana Pérez' },
      subject: 'Certificado de notas',
      awaitingAnswer: true,
    });
    await expect(service.schools(sofia)).resolves.toEqual([{ id: 'S1', name: 'S1' }]);
  });

  it('lets admins see every school of their organization @BR-COM-004.6', async () => {
    const { service } = setup();
    expect((await service.list(admin)).map((c) => c.id)).toEqual(['I1', 'I2']);
    expect((await service.list(admin, { schoolId: 'S2' })).map((c) => c.id)).toEqual(['I2']);
    expect(await service.list(foreignAdmin)).toEqual([]);
  });

  it("hides other schools' conversations with 404 @BR-COM-004.6", async () => {
    const { service } = setup();
    await expect(service.get(sofia, 'I2')).rejects.toThrow(new NotFoundException(INBOX_CONVERSATION_NOT_FOUND));
    await expect(service.send(sofia, 'I2', 'Hola')).rejects.toThrow(
      new NotFoundException(INBOX_CONVERSATION_NOT_FOUND),
    );
    await expect(service.get(teacher, 'I1')).rejects.toThrow(new NotFoundException(INBOX_CONVERSATION_NOT_FOUND));
    await expect(service.get(foreignAdmin, 'I1')).rejects.toThrow(new NotFoundException(INBOX_CONVERSATION_NOT_FOUND));
  });

  it('never serves parents or students @BR-COM-004.6 @BR-COM-003.7', async () => {
    const { service } = setup();
    await expect(service.list(parent)).rejects.toThrow(new ForbiddenException(NO_STUDENTS_DIRECT));
    await expect(service.get(student, 'I1')).rejects.toThrow(new ForbiddenException(NO_STUDENTS_DIRECT));
  });

  it('shows staff the real authors and marks the conversation read @FR-COM-004.9 @BR-COM-004.14', async () => {
    const { service, prisma } = setup();
    const detail = await service.get(sofia, 'I1');
    expect(detail.messages).toEqual([
      expect.objectContaining({
        id: 'M1',
        fromParent: true,
        mine: false,
        sender: { id: 'u-parent', name: 'u-parent' },
      }),
      expect.objectContaining({ id: 'M2', fromParent: false, mine: true, sender: { id: 'u-staff', name: 'u-staff' } }),
    ]);
    expect(prisma.directConversation.update).toHaveBeenCalledWith({
      where: { id: 'I1' },
      data: { staffLastReadAt: expect.any(Date) },
    });
  });

  it('lets any handler of the school answer @FR-COM-004.11', async () => {
    const { service, sent } = setup();
    await service.send(sofia, 'I1', '  Se lo enviamos mañana.  ');
    expect(sent).toEqual([
      expect.objectContaining({ conversationId: 'I1', senderId: 'u-staff', body: 'Se lo enviamos mañana.' }),
    ]);
    await expect(service.send(sofia, 'I1', '   ')).rejects.toThrow(new BadRequestException(EMPTY_MESSAGE));
  });

  describe('handlers (FR-COM-004.15)', () => {
    it('lets admins list, add and remove handlers @FR-COM-004.15', async () => {
      const { service } = setup();
      const { handlers, candidates } = await service.handlers(admin, 'S1');
      expect(handlers.map((h) => h.userId)).toEqual(['u-staff']);
      expect(candidates.map((h) => h.userId)).toEqual(['u-staff2']);
      expect((await service.addHandler(admin, 'S1', 'u-staff2')).map((h) => h.userId)).toEqual(['u-staff', 'u-staff2']);
      expect((await service.removeHandler(admin, 'S1', 'u-staff')).map((h) => h.userId)).toEqual(['u-staff2']);
    });

    it('only adds users whose role grants the inbox, from the same organization @FR-COM-004.15', async () => {
      const { service, prisma } = setup();
      await expect(service.addHandler(admin, 'S1', 'u-teacher')).rejects.toThrow(
        new BadRequestException(NOT_AN_INBOX_USER),
      );
      const { where } = prisma.user.count.mock.calls[0][0];
      expect(where.role).toEqual({
        name: { notIn: ['ORG_ADMIN', 'ADMIN', 'SYSADMIN'] },
        permissions: { some: { descriptiveId: 'COMMUNICATION_INBOX' } },
      });
    });

    it('is for admins of the school only @FR-COM-004.15', async () => {
      const { service } = setup();
      await expect(service.handlers(sofia, 'S1')).rejects.toThrow(new ForbiddenException(INBOX_ADMINS_ONLY));
      await expect(service.addHandler(teacher, 'S1', 'u-staff2')).rejects.toThrow(
        new ForbiddenException(INBOX_ADMINS_ONLY),
      );
      await expect(service.handlers(foreignAdmin, 'S1')).rejects.toThrow(new NotFoundException(SCHOOL_NOT_FOUND));
    });
  });
});
