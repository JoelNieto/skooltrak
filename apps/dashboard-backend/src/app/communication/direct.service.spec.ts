import { errorText } from '@/auth/errors';
import { noMentions } from './test-mentions';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { DirectService } from './direct.service';

/**
 * COM-003 direct messages. Teacher T1 (u-teacher) reaches student st-1, whose parent is u-parent.
 * Student st-9 is outside the teacher's courses and groups.
 */
const user = (userId: string, role: string, organizationId = 'org-1') => ({ userId, role, organizationId }) as never;
const admin = user('u-admin', 'ORG_ADMIN');
const teacher = user('u-teacher', 'TEACHER');
const parent = user('u-parent', 'PARENT');
const student = user('u-student', 'STUDENT');

const person = (id: string) => ({ id, name: id, firstName: id, lastName: '' });
const conversation = {
  id: 'D1',
  organizationId: 'org-1',
  staffUserId: 'u-teacher',
  parentUserId: 'u-parent',
  studentId: 'st-1',
  staffLastReadAt: null,
  parentLastReadAt: null,
  lastMessageAt: new Date('2026-11-20T10:00:00Z'),
  createdAt: new Date('2026-11-20T09:00:00Z'),
  startedById: 'u-teacher',
  kind: 'TEACHER',
  staffUser: person('u-teacher'),
  parentUser: person('u-parent'),
  student: { id: 'st-1', firstName: 'Ana', fatherName: 'Pérez' },
  messages: [],
};

/** Whether a student `where` reaches the student id: admins reach all; teachers only st-1. */
const reaches = (where: { AND?: Array<Record<string, unknown>> }, id: string) => {
  const reach = where.AND?.[1] as { OR?: unknown } | undefined;
  return !reach?.OR || id === 'st-1';
};

function setup(opts: { existing?: boolean } = {}) {
  const created: unknown[] = [];
  const prisma = {
    teacher: {
      findFirst: jest.fn(async ({ where }) => (where.userId === 'u-teacher' ? { id: 'T1' } : null)),
      findMany: jest.fn(async () => []),
    },
    course: { findMany: jest.fn(async () => []) },
    student: {
      findFirst: jest.fn(async ({ where }) => {
        const { id } = where.AND[0];
        return ['st-1', 'st-9'].includes(id) && reaches(where, id) ? { parents: [{ id: 'p1' }] } : null;
      }),
      count: jest.fn(async ({ where }) => (reaches(where, where.AND[0].id) ? 1 : 0)),
    },
    parent: { count: jest.fn(async () => 1) },
    directConversation: {
      findFirst: jest.fn(async ({ where }) => {
        if (where.OR) {
          const [asStaff, asParent] = where.OR as Array<Record<string, string>>;
          const staffIds = [conversation.staffUserId, ...created.map((c) => (c as { staffUserId: string }).staffUserId)];
          if (where.id !== 'D1') return null;
          if (asParent['parentUserId'] === conversation.parentUserId) return conversation;
          return staffIds.includes(asStaff['staffUserId'])
            ? { ...conversation, staffUserId: asStaff['staffUserId'], staffUser: person(asStaff['staffUserId']) }
            : null;
        }
        return opts.existing ? { id: 'D1' } : null;
      }),
      create: jest.fn(async ({ data }) => {
        created.push(data);
        return { id: 'D1' };
      }),
      update: jest.fn(async () => conversation),
      findMany: jest.fn(async () => []),
    },
    directMessage: { findMany: jest.fn(async () => []), count: jest.fn(async () => 0), create: jest.fn() },
    // COM-003-S04: get() tells whether the conversation has an open report.
    directConversationReport: { count: jest.fn(async () => 0) },
    $transaction: jest.fn(async (ops: unknown[]) => [{ id: 'M1', createdAt: new Date() }, ops[1]]),
  };
  return { service: new DirectService(prisma as never, noMentions), prisma, created };
}

describe('DirectService (COM-003)', () => {
  it('is never available to students @BR-COM-003.7', async () => {
    const { service } = setup();
    await expect(service.list(student)).rejects.toMatchObject({ status: 403, message: errorText('communication.noStudentsDirect') });
    await expect(service.get(student, 'D1')).rejects.toMatchObject({ status: 403, message: errorText('communication.noStudentsDirect') });
    await expect(service.unreadCount(student)).resolves.toBe(0);
  });

  it('only lets staff start a conversation @BR-COM-003.1', async () => {
    const { service } = setup();
    await expect(service.start(parent, { parentUserId: 'u-parent' })).rejects.toMatchObject({ status: 403, message: errorText('communication.staffOnly') });
    await expect(service.start(student, { parentUserId: 'u-parent' })).rejects.toMatchObject({ status: 403, message: errorText('communication.staffOnly') });
  });

  it("limits teachers to their students' parents; admins reach the organization @BR-COM-003.8", async () => {
    const { service, created } = setup();
    await expect(service.start(teacher, { parentUserId: 'u-parent', studentId: 'st-9' })).rejects.toMatchObject({ status: 404, message: errorText('auth.studentNotFound') });
    await service.start(teacher, { parentUserId: 'u-parent', studentId: 'st-1' });
    await service.start(admin, { parentUserId: 'u-parent', studentId: 'st-9' });
    expect(created).toEqual([
      { organizationId: 'org-1', staffUserId: 'u-teacher', parentUserId: 'u-parent', studentId: 'st-1', startedById: 'u-teacher' },
      { organizationId: 'org-1', staffUserId: 'u-admin', parentUserId: 'u-parent', studentId: 'st-9', startedById: 'u-admin' },
    ]);
  });

  it('requires the parent to be linked to the child @BR-COM-003.8', async () => {
    const { service, prisma } = setup();
    prisma.student.findFirst.mockResolvedValueOnce({ parents: [] } as never);
    await expect(service.start(teacher, { parentUserId: 'u-other', studentId: 'st-1' })).rejects.toMatchObject({ status: 400, message: errorText('communication.guardianNotLinked') });
  });

  it('reopens the existing conversation instead of creating another @FR-COM-003.12', async () => {
    const { service, created } = setup({ existing: true });
    const detail = await service.start(teacher, { parentUserId: 'u-parent', studentId: 'st-1' });
    expect(created).toEqual([]);
    expect(detail.id).toBe('D1');
    expect(detail.side).toBe('STAFF');
  });

  it('appends the first message to the conversation it reopens, with one call @FR-COM-003.12 @FR-COM-006.10', async () => {
    const { service, created, prisma } = setup({ existing: true });
    const detail = await service.start(teacher, { parentUserId: 'u-parent', studentId: 'st-1', body: ' Hola de nuevo ' });
    expect(created).toEqual([]);
    expect(detail.id).toBe('D1');
    expect(prisma.directMessage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ conversationId: 'D1', senderId: 'u-teacher', body: 'Hola de nuevo' }),
    });
  });

  it('shows a conversation only to its two participants @BR-COM-003.9', async () => {
    const { service } = setup();
    await expect(service.get(parent, 'D1')).resolves.toEqual(expect.objectContaining({ side: 'PARENT' }));
    await expect(service.get(user('u-other-parent', 'PARENT'), 'D1')).rejects.toMatchObject({ status: 404, message: errorText('communication.conversationNotFound') });
    await expect(service.send(admin, 'D1', { body: 'Hola' })).rejects.toMatchObject({ status: 404, message: errorText('communication.conversationNotFound') });
  });

  it('lets the parent reply @FR-COM-003.13', async () => {
    const { service, prisma } = setup();
    await service.send(parent, 'D1', { body: ' Gracias ' });
    expect(prisma.directMessage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ conversationId: 'D1', senderId: 'u-parent', body: 'Gracias' }),
    });
    expect(prisma.directConversation.update).toHaveBeenCalledWith({
      where: { id: 'D1' },
      data: expect.objectContaining({ parentLastReadAt: expect.any(Date), lastMessageAt: expect.any(Date) }),
    });
  });

  describe('mentions (ACA-003-S02)', () => {
    const mentioned = [{ key: 'MAT7-12', assignmentId: 'A1' }];
    const stub = () => ({
      resolveForAuthor: jest.fn(async () => mentioned),
      forReader: jest.fn(async (_user: unknown, messages: { id: string }[]) =>
        new Map(messages.map((m) => [m.id, [{ key: 'MAT7-12', assignmentId: 'A1', title: 'Guía 4: fracciones', courseName: 'Matemáticas 7°' }]])),
      ),
    });
    const withMentions = (mentions: ReturnType<typeof stub>) => {
      const base = setup();
      return { ...base, service: new DirectService(base.prisma as never, mentions as never), mentions };
    };

    it("stores the author's mentions in the message's own write, with the child's school as context @FR-ACA-003.6", async () => {
      const { service, prisma, mentions } = withMentions(stub());
      prisma.directConversation.findFirst.mockResolvedValueOnce({
        ...conversation,
        student: { ...conversation.student, schoolId: 'S1' },
      } as never);
      await service.send(parent, 'D1', { body: ' Tengo una duda sobre mat7-12, gracias ' });
      expect(mentions.resolveForAuthor).toHaveBeenCalledWith(parent, 'Tengo una duda sobre mat7-12, gracias', 'S1');
      // The message and its mentions are one create inside the transaction with the conversation update.
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.directMessage.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          body: 'Tengo una duda sobre mat7-12, gracias',
          mentions: { create: [{ key: 'MAT7-12', assignmentId: 'A1' }] },
        }),
      });
    });

    it("uses an inbox conversation's school, and none for a conversation without child or school @BR-ACA-003.6", async () => {
      const { service, prisma, mentions } = withMentions(stub());
      prisma.directConversation.findFirst.mockResolvedValueOnce({ ...conversation, schoolId: 'S2' } as never);
      await service.send(parent, 'D1', { body: 'MAT7-12' });
      expect(mentions.resolveForAuthor).toHaveBeenLastCalledWith(parent, 'MAT7-12', 'S2');
      prisma.directConversation.findFirst.mockResolvedValueOnce({ ...conversation, student: null } as never);
      await service.send(parent, 'D1', { body: 'MAT7-12' });
      expect(mentions.resolveForAuthor).toHaveBeenLastCalledWith(parent, 'MAT7-12', undefined);
    });

    it('writes no mention rows when none resolves @FR-ACA-003.6', async () => {
      const none = { ...stub(), resolveForAuthor: jest.fn(async () => []) };
      const { service, prisma } = withMentions(none as never);
      await service.send(parent, 'D1', { body: 'Hola' });
      expect(prisma.directMessage.create).toHaveBeenCalledWith({
        data: { conversationId: 'D1', senderId: 'u-parent', body: 'Hola', createdAt: expect.any(Date) },
      });
    });

    it('draws each message with the mentions the reader may see @FR-ACA-003.7', async () => {
      const { service, prisma, mentions } = withMentions(stub());
      prisma.directMessage.findMany.mockResolvedValueOnce([
        { id: 'M1', body: 'Sobre MAT7-12', senderId: 'u-parent', sender: person('u-parent'), createdAt: new Date(), mentions: mentioned },
      ] as never);
      const detail = await service.get(teacher, 'D1');
      expect(mentions.forReader).toHaveBeenCalledTimes(1);
      // ACA-003-S04: the conversation's child goes along, for a parent's chips to open first.
      expect(mentions.forReader).toHaveBeenCalledWith(teacher, [expect.objectContaining({ id: 'M1' })], { studentId: 'st-1' });
      expect(detail.messages[0].mentions).toEqual([expect.objectContaining({ key: 'MAT7-12', title: 'Guía 4: fracciones' })]);
    });
  });
});
