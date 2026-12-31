import { errorText } from '@/auth/errors';
import { noMentions } from './test-mentions';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
const sendUserInvitation = jest.fn();
jest.mock('@/auth', () => ({
  OnboardingStep: { COMPLETED: 'completed' },
  sendUserInvitation: (...args: unknown[]) => sendUserInvitation(...args),
}));

import { InboxService } from './inbox.service';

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
  assigneeUserId: null as string | null,
  assignee: null as ReturnType<typeof person> | null,
  status: 'OPEN' as 'OPEN' | 'RESOLVED',
  resolvedAt: null as Date | null,
  resolvedById: null as string | null,
  resolvedBy: null as ReturnType<typeof person> | null,
  categoryId: 'K1' as string | null,
  category: { id: 'K1', name: 'Pagos' } as { id: string; name: string } | null,
  messages: [{ body: '¿Me envían el certificado?', senderId: 'u-parent', createdAt: new Date('2026-12-01T10:00:00Z') }],
});

/** The school ids a `school` where reaches for the caller (admins: every school of org-1). */
function schoolsFor(where: { organizationId?: string; inboxHandlers?: { some: { userId: string } } }): string[] {
  if (where.organizationId !== 'org-1') return [];
  if (!where.inboxHandlers) return ['S1', 'S2'];
  const userId = where.inboxHandlers.some.userId;
  return ['S1', 'S2'].filter((id) => handlerRows.some((h) => h.schoolId === id && h.userId === userId));
}
/** The current test's handler rows (setup() resets them). */
let handlerRows: Array<{ schoolId: string; userId: string }> = [];

function setup() {
  const rows = [conversation('I1', 'S1'), conversation('I2', 'S2')];
  const handlers: Array<{ schoolId: string; userId: string }> = [{ schoolId: 'S1', userId: 'u-staff' }];
  handlerRows = handlers;
  const sent: unknown[] = [];
  const events: Array<Record<string, unknown>> = [];
  const reads = new Map<string, Date>();
  const assign = (row: (typeof rows)[number], userId: string | null) => {
    row.assigneeUserId = userId;
    row.assignee = userId ? person(userId) : null;
  };
  const created: Array<Record<string, unknown>> = [];
  const statuses: Array<{ userId: string; status: string }> = [];
  const existing: Record<string, { id: string; organizationId: string | null; role: { name: string } | null }> = {
    'sofia@colegio.test': { id: 'u-staff', organizationId: 'org-1', role: { name: 'STAFF' } },
    'luis@colegio.test': { id: 'u-teacher', organizationId: 'org-1', role: { name: 'TEACHER' } },
    'otra@colegio.test': { id: 'u-x', organizationId: 'org-2', role: { name: 'STAFF' } },
    'nueva@gmail.test': { id: 'u-y', organizationId: null, role: null },
  };
  const visible = (where: { AND: Array<Record<string, unknown>> }) => {
    const access = where.AND.find((w) => 'kind' in w) as {
      organizationId: string;
      school: Parameters<typeof schoolsFor>[0];
    };
    const schools = access.organizationId === 'org-1' ? schoolsFor(access.school) : [];
    const id = (where.AND.find((w) => 'id' in w) as { id?: string } | undefined)?.id;
    const schoolId = (where.AND.find((w) => 'schoolId' in w) as { schoolId?: string } | undefined)?.schoolId;
    const assignee = where.AND.find((w) => 'assigneeUserId' in w) as { assigneeUserId: string | null } | undefined;
    const status = where.AND.find((w) => 'status' in w) as { status: string } | undefined;
    return rows.filter(
      (r) =>
        schools.includes(r.schoolId) &&
        (!id || r.id === id) &&
        (!schoolId || r.schoolId === schoolId) &&
        (!assignee || r.assigneeUserId === assignee.assigneeUserId) &&
        (!status || r.status === status.status),
    );
  };
  const prisma = {
    school: {
      findMany: jest.fn(async ({ where }) => schoolsFor(where).map((id) => ({ id, name: id }))),
      count: jest.fn(async ({ where }) => {
        // COM-004-S03 assignees(): a school the caller handles.
        if (where.AND) return schoolsFor(where.AND[1]).includes(where.AND[0].id) ? 1 : 0;
        return where.organizationId === 'org-1' && ['S1', 'S2'].includes(where.id) ? 1 : 0;
      }),
    },
    directConversation: {
      findMany: jest.fn(async ({ where }) =>
        where.AND
          ? visible(where)
          : rows.filter(
              (r) =>
                r.schoolId === where.schoolId &&
                r.assigneeUserId === where.assigneeUserId &&
                (!where.status || r.status === where.status),
            ),
      ),
      findFirst: jest.fn(async ({ where }) => visible(where)[0] ?? null),
      update: jest.fn(async ({ where, data }) => {
        // COM-004-S06: a category change.
        const row = rows.find((r) => r.id === where.id);
        if (row && data.categoryId) {
          row.categoryId = data.categoryId;
          row.category = { id: data.categoryId, name: data.categoryId };
        }
        return {};
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        const hit = rows.filter((r) =>
          where.id?.in
            ? where.id.in.includes(r.id)
            : r.id === where.id &&
              (!('assigneeUserId' in where) || r.assigneeUserId === where.assigneeUserId) &&
              (!('status' in where) || r.status === where.status),
        );
        hit.forEach((r) => {
          if ('assigneeUserId' in data) assign(r, data.assigneeUserId);
          if ('status' in data) {
            r.status = data.status;
            r.resolvedAt = data.resolvedAt;
            r.resolvedById = data.resolvedById;
            r.resolvedBy = data.resolvedById ? person(data.resolvedById) : null;
          }
        });
        return { count: hit.length };
      }),
    },
    // COM-004-S06: S1's categories K1 (active), K2 (active), K3 (inactive); S2's K9.
    schoolInboxCategory: {
      count: jest.fn(async ({ where }) => {
        if (where.id) {
          const all: Record<string, [string, boolean]> = {
            K1: ['S1', true],
            K2: ['S1', true],
            K3: ['S1', false],
            K9: ['S2', true],
          };
          const c = all[where.id];
          return c && c[0] === where.schoolId && c[1] === where.active ? 1 : 0;
        }
        return 3;
      }),
      createMany: jest.fn(),
      findMany: jest.fn(async () => [
        { id: 'K1', name: 'Pagos', active: true },
        { id: 'K2', name: 'Transporte', active: true },
        { id: 'K3', name: 'Uniformes', active: false },
      ]),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    // COM-004-S05: per-handler read state.
    directInboxRead: {
      upsert: jest.fn(async ({ where, update }) => {
        const k = `${where.conversationId_userId.conversationId}|${where.conversationId_userId.userId}`;
        reads.set(k, update.lastReadAt);
      }),
      findMany: jest.fn(async ({ where }) =>
        (where.conversationId.in as string[]).flatMap((conversationId) => {
          const lastReadAt = reads.get(`${conversationId}|${where.userId}`);
          return lastReadAt ? [{ conversationId, lastReadAt }] : [];
        }),
      ),
    },
    directInboxEvent: {
      create: jest.fn(async ({ data }) => events.push(data)),
      createMany: jest.fn(async ({ data }) => events.push(...data)),
      findMany: jest.fn(async ({ where }) =>
        events
          .filter((e) => e['conversationId'] === where.conversationId)
          .map((e, i) => ({
            id: `E${i}`,
            ...e,
            actor: e['actorId'] ? person(e['actorId'] as string) : null,
            assignee: e['assigneeUserId'] ? person(e['assigneeUserId'] as string) : null,
            category: e['categoryId'] ? { id: e['categoryId'], name: e['categoryId'] } : null,
            createdAt: new Date(),
          })),
      ),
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
      // One message from the parent per conversation, at 10:00; unread unless opened since.
      count: jest.fn(async ({ where }) => (where.NOT.senderId === 'u-parent' || where.createdAt ? 0 : 1)),
    },
    $transaction: jest.fn(async (ops: Array<{ data: unknown }> | ((tx: unknown) => Promise<unknown>)) => {
      // COM-004-S08: the invitation runs an interactive transaction on the same mock.
      if (typeof ops === 'function') return ops(prisma);
      if (!('data' in ops[0])) return Promise.all(ops);
      sent.push(ops[0].data);
      return [{ id: 'M3', createdAt: new Date() }, {}];
    }),
    role: { findFirstOrThrow: jest.fn(async () => ({ id: 'role-staff' })) },
    organization: { findUnique: jest.fn(async () => ({ name: 'Organización 1' })) },
    account: { create: jest.fn(async () => ({})) },
    invitationStatus: {
      findMany: jest.fn(async () => statuses),
      upsert: jest.fn(async ({ create }) => statuses.push(create)),
    },
    onboardingAuditLog: { create: jest.fn(async () => ({})) },
    schoolInboxHandler: {
      findMany: jest.fn(async ({ where }) =>
        handlers
          .filter((h) => h.schoolId === where.schoolId)
          .map((h) => ({ user: { ...person(h.userId), email: `${h.userId}@x`, role: { name: 'STAFF' } } })),
      ),
      upsert: jest.fn(async ({ create }) => handlers.push({ schoolId: create.schoolId, userId: create.userId })),
      create: jest.fn(async ({ data }) => handlers.push({ schoolId: data.schoolId, userId: data.userId })),
      count: jest.fn(async ({ where }) =>
        handlers.some((h) => h.schoolId === where.schoolId && h.userId === where.userId) ? 1 : 0,
      ),
      deleteMany: jest.fn(async ({ where }) => {
        const i = handlers.findIndex((h) => h.schoolId === where.schoolId && h.userId === where.userId);
        if (i >= 0) handlers.splice(i, 1);
      }),
    },
    user: {
      // COM-004-S08: accounts that already exist, by email.
      findUnique: jest.fn(async ({ where }) => existing[where.email] ?? null),
      create: jest.fn(async ({ data }) => {
        created.push(data);
        return { id: 'u-new' };
      }),
      // Eligible: u-staff and u-staff2 (STAFF role, org-1); never admins, teachers or other organizations.
      findMany: jest.fn(async () => [{ ...person('u-staff2'), email: 'u-staff2@x', role: { name: 'STAFF' } }]),
      count: jest.fn(async ({ where }) => {
        // COM-004-S03: is the assignee an admin of the organization (they handle every school)?
        if (where.role?.name?.in) return where.id === 'u-admin' && where.organizationId === 'org-1' ? 1 : 0;
        return ['u-staff', 'u-staff2'].includes(where.id) && where.organizationId === 'org-1' ? 1 : 0;
      }),
    },
  };
  return { service: new InboxService(prisma as never, noMentions), prisma, handlers, sent, created, statuses, rows, events };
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
    await expect(service.get(sofia, 'I2')).rejects.toMatchObject({ status: 404, message: errorText('communication.conversationNotFound') });
    await expect(service.send(sofia, 'I2', 'Hola')).rejects.toMatchObject({ status: 404, message: errorText('communication.conversationNotFound') });
    await expect(service.get(teacher, 'I1')).rejects.toMatchObject({ status: 404, message: errorText('communication.conversationNotFound') });
    await expect(service.get(foreignAdmin, 'I1')).rejects.toMatchObject({ status: 404, message: errorText('communication.conversationNotFound') });
  });

  it('never serves parents or students @BR-COM-004.6 @BR-COM-003.7', async () => {
    const { service } = setup();
    await expect(service.list(parent)).rejects.toMatchObject({ status: 403, message: errorText('communication.noStudentsDirect') });
    await expect(service.get(student, 'I1')).rejects.toMatchObject({ status: 403, message: errorText('communication.noStudentsDirect') });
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

  describe('assignment (COM-004-S03)', () => {
    const sofia2 = user('u-staff2', 'STAFF');

    it('lets a handler take an unassigned conversation, with history @FR-COM-004.10', async () => {
      const { service } = setup();
      const detail = await service.assign(sofia, 'I1');
      expect(detail.assignee).toEqual({ id: 'u-staff', name: 'u-staff' });
      expect(detail.history).toEqual([
        expect.objectContaining({
          type: 'ASSIGNED',
          actor: { id: 'u-staff', name: 'u-staff' },
          assignee: { id: 'u-staff', name: 'u-staff' },
        }),
      ]);
      expect(detail).toMatchObject({ canTake: false, canReassign: true });
    });

    it('filters Sin asignar and Asignadas a mí @FR-COM-004.9', async () => {
      const { service } = setup();
      await service.assign(admin, 'I2');
      expect((await service.list(admin, { filter: 'UNASSIGNED' })).map((c) => c.id)).toEqual(['I1']);
      expect((await service.list(admin, { filter: 'MINE' })).map((c) => c.id)).toEqual(['I2']);
      expect((await service.list(admin, { filter: 'ALL' })).map((c) => c.id)).toEqual(['I1', 'I2']);
    });

    it('refuses taking one someone already took (409) @BR-COM-004.7', async () => {
      const { service, handlers } = setup();
      handlers.push({ schoolId: 'S1', userId: 'u-staff2' });
      await service.assign(sofia, 'I1');
      await expect(service.assign(sofia2, 'I1')).rejects.toMatchObject({ status: 409, message: errorText('communication.alreadyTaken') });
    });

    it('lets only the assignee or an admin reassign, to a handler of the school @BR-COM-004.7', async () => {
      const { service, handlers, events } = setup();
      handlers.push({ schoolId: 'S1', userId: 'u-staff2' });
      // Unassigned: a handler can't hand it to someone else; an admin can.
      await expect(service.assign(sofia, 'I1', 'u-staff2')).rejects.toMatchObject({ status: 403, message: errorText('communication.assigneeOnly') });
      await service.assign(admin, 'I1', 'u-staff2');
      // Assigned to u-staff2: Sofía can't reassign it.
      await expect(service.assign(sofia, 'I1', 'u-admin')).rejects.toMatchObject({ status: 403, message: errorText('communication.assigneeOnly') });
      // The assignee passes it on; only to someone who handles the school.
      await expect(service.assign(sofia2, 'I1', 'u-teacher')).rejects.toMatchObject({ status: 400, message: errorText('communication.notSchoolHandler') });
      const detail = await service.assign(sofia2, 'I1', 'u-staff');
      expect(detail.assignee?.id).toBe('u-staff');
      expect(events.map((e) => [e['actorId'], e['assigneeUserId']])).toEqual([
        ['u-admin', 'u-staff2'],
        ['u-staff2', 'u-staff'],
      ]);
    });

    it('lists the handlers of a school the caller handles @FR-COM-004.10', async () => {
      const { service } = setup();
      expect((await service.assignees(sofia, 'S1')).map((h) => h.userId)).toEqual(['u-staff']);
      await expect(service.assignees(sofia, 'S2')).rejects.toMatchObject({ status: 404, message: errorText('access.schoolNotFound') });
    });

    it('assigns an unassigned conversation to whoever answers it @BR-COM-004.8', async () => {
      const { service, rows, events } = setup();
      await service.send(sofia, 'I1', 'Se lo enviamos mañana.');
      expect(rows[0].assigneeUserId).toBe('u-staff');
      expect(events).toEqual([
        { conversationId: 'I1', type: 'ASSIGNED', actorId: 'u-staff', assigneeUserId: 'u-staff' },
      ]);
      // Already assigned: answering doesn't change it.
      await service.send(admin, 'I1', 'Y le confirmo por aquí.');
      expect(rows[0].assigneeUserId).toBe('u-staff');
      expect(events).toHaveLength(1);
    });

    it("puts a removed handler's conversations back to Sin asignar @BR-COM-004.6", async () => {
      const { service, rows, events } = setup();
      await service.assign(sofia, 'I1');
      await service.removeHandler(admin, 'S1', 'u-staff');
      expect(rows[0].assigneeUserId).toBeNull();
      expect(events[events.length - 1]).toEqual({
        conversationId: 'I1',
        type: 'UNASSIGNED',
        actorId: 'u-admin',
        assigneeUserId: 'u-staff',
      });
    });
  });

  describe('categories (COM-004-S06)', () => {
    it('filters by category @FR-COM-004.9', async () => {
      const { service, prisma } = setup();
      await service.list(sofia, { categoryId: 'K2' });
      const { where } = prisma.directConversation.findMany.mock.calls[0][0] as { where: { AND: object[] } };
      expect(where.AND).toContainEqual({ categoryId: 'K2' });
    });

    it('lets any handler move an open conversation to another active category of its school @FR-COM-004.12 @BR-COM-004.13', async () => {
      const { service, events } = setup();
      const detail = await service.changeCategory(sofia, 'I1', 'K2');
      expect(detail.category).toEqual({ id: 'K2', name: 'K2' });
      expect(events).toEqual([
        { conversationId: 'I1', type: 'CATEGORY_CHANGED', actorId: 'u-staff', categoryId: 'K2' },
      ]);
      for (const categoryId of ['K3', 'K9', 'nope']) {
        await expect(service.changeCategory(sofia, 'I1', categoryId)).rejects.toMatchObject({ status: 400, message: errorText('communication.categoryNotInSchool') });
      }
      await expect(service.changeCategory(sofia, 'I2', 'K9')).rejects.toMatchObject({ status: 404, message: errorText('communication.conversationNotFound') });
    });

    it('keeps a resolved conversation in its category @FR-COM-004.12', async () => {
      const { service } = setup();
      await service.assign(sofia, 'I1');
      await service.resolve(sofia, 'I1');
      await expect(service.changeCategory(sofia, 'I1', 'K2')).rejects.toMatchObject({ status: 400, message: errorText('communication.categoryOnlyOpen') });
    });

    it('lists the categories of a school the caller handles @FR-COM-004.9', async () => {
      const { service } = setup();
      expect((await service.categoryOptions(sofia, 'S1')).map((c) => c.id)).toEqual(['K1', 'K2', 'K3']);
      await expect(service.categoryOptions(sofia, 'S2')).rejects.toMatchObject({ status: 404, message: errorText('access.schoolNotFound') });
    });

    it("stops a removed handler from getting a category's new conversations @BR-COM-004.13", async () => {
      const { service, prisma } = setup();
      await service.removeHandler(admin, 'S1', 'u-staff');
      expect(prisma.schoolInboxCategory.updateMany).toHaveBeenCalledWith({
        where: { schoolId: 'S1', defaultAssigneeUserId: 'u-staff' },
        data: { defaultAssigneeUserId: null },
      });
    });
  });

  describe('badges (COM-004-S05)', () => {
    it('counts unread per handler; opening marks it read only for that handler @BR-COM-004.10', async () => {
      const { service, handlers } = setup();
      handlers.push({ schoolId: 'S1', userId: 'u-staff2' });
      const sofia2 = user('u-staff2', 'STAFF');
      expect((await service.list(sofia)).map((c) => c.unread)).toEqual([1]);
      await service.get(sofia, 'I1');
      expect((await service.list(sofia)).map((c) => c.unread)).toEqual([0]);
      expect((await service.list(sofia2)).map((c) => c.unread)).toEqual([1]);
    });

    it("badges unassigned ones and the caller's own awaiting an answer @FR-COM-004.13 @BR-COM-004.10", async () => {
      const { service, prisma } = setup();
      const open = (assigneeUserId: string | null, last: string) => ({
        assigneeUserId,
        parentUserId: 'u-parent',
        messages: [{ senderId: last }],
      });
      prisma.directConversation.findMany.mockResolvedValueOnce([
        open(null, 'u-parent'),
        open(null, 'u-staff2'),
        open('u-staff', 'u-parent'),
        open('u-staff', 'u-staff'),
        open('u-staff2', 'u-parent'),
      ] as never);
      await expect(service.badge(sofia)).resolves.toBe(3);
      const { where } = prisma.directConversation.findMany.mock.calls[0][0] as { where: { AND: unknown[] } };
      expect(where.AND[1]).toEqual({ kind: 'SCHOOL_INBOX', status: 'OPEN', messages: { some: {} } });
    });

    it('is 0 for parents and students @FR-COM-004.13', async () => {
      const { service } = setup();
      await expect(service.badge(parent)).resolves.toBe(0);
      await expect(service.badge(student)).resolves.toBe(0);
    });
  });

  describe('status (COM-004-S04)', () => {
    it('lets the assignee resolve it; it leaves the open lists for Resueltas @FR-COM-004.12 @FR-COM-004.9', async () => {
      const { service, events } = setup();
      await service.assign(sofia, 'I1');
      const detail = await service.resolve(sofia, 'I1');
      expect(detail).toMatchObject({
        status: 'RESOLVED',
        resolvedBy: { id: 'u-staff' },
        canResolve: false,
        canReopen: true,
        canTake: false,
        awaitingAnswer: false,
      });
      expect(events[events.length - 1]).toEqual({ conversationId: 'I1', type: 'RESOLVED', actorId: 'u-staff' });
      expect((await service.list(sofia)).map((c) => c.id)).toEqual([]);
      expect((await service.list(sofia, { filter: 'RESOLVED' })).map((c) => c.id)).toEqual(['I1']);
      // Twice: no change, no second event.
      await service.resolve(sofia, 'I1');
      expect(events.filter((e) => e['type'] === 'RESOLVED')).toHaveLength(1);
    });

    it('lets only the assignee or an admin resolve @BR-COM-004.9', async () => {
      const { service, handlers } = setup();
      handlers.push({ schoolId: 'S1', userId: 'u-staff2' });
      const sofia2 = user('u-staff2', 'STAFF');
      await expect(service.resolve(sofia, 'I1')).rejects.toMatchObject({ status: 403, message: errorText('communication.assigneeResolvesOnly') });
      await service.assign(sofia, 'I1');
      await expect(service.resolve(sofia2, 'I1')).rejects.toMatchObject({ status: 403, message: errorText('communication.assigneeResolvesOnly') });
      await expect(service.resolve(admin, 'I1')).resolves.toMatchObject({
        status: 'RESOLVED',
        resolvedBy: { id: 'u-admin' },
      });
    });

    it('lets any handler reopen it, keeping the assignee @FR-COM-004.12', async () => {
      const { service, handlers, events } = setup();
      handlers.push({ schoolId: 'S1', userId: 'u-staff2' });
      await service.assign(sofia, 'I1');
      await service.resolve(sofia, 'I1');
      const detail = await service.reopen(user('u-staff2', 'STAFF'), 'I1');
      expect(detail).toMatchObject({ status: 'OPEN', resolvedAt: null, assignee: { id: 'u-staff' }, canReopen: false });
      expect(events[events.length - 1]).toEqual({ conversationId: 'I1', type: 'REOPENED', actorId: 'u-staff2' });
    });

    it("keeps a removed handler's resolved conversations as they were @BR-COM-004.6", async () => {
      const { service, rows } = setup();
      await service.assign(sofia, 'I1');
      await service.resolve(sofia, 'I1');
      await service.removeHandler(admin, 'S1', 'u-staff');
      expect(rows[0]).toMatchObject({ status: 'RESOLVED', assigneeUserId: 'u-staff' });
    });
  });

  it('lets any handler of the school answer @FR-COM-004.11', async () => {
    const { service, sent } = setup();
    await service.send(sofia, 'I1', '  Se lo enviamos mañana.  ');
    expect(sent).toEqual([
      expect.objectContaining({ conversationId: 'I1', senderId: 'u-staff', body: 'Se lo enviamos mañana.' }),
    ]);
    await expect(service.send(sofia, 'I1', '   ')).rejects.toMatchObject({ status: 400, message: errorText('communication.emptyMessage') });
  });

  describe('mentions (ACA-003-S02)', () => {
    const mentioned = [{ key: 'MAT7-12', assignmentId: 'A1' }];
    const stub = () => ({
      resolveForAuthor: jest.fn(async () => mentioned),
      forReader: jest.fn(async (_user: unknown, messages: { id: string }[]) => new Map(messages.map((m) => [m.id, [{ key: 'MAT7-12' }]]))),
    });
    const withMentions = (mentions: ReturnType<typeof stub>) => {
      const base = setup();
      return { ...base, service: new InboxService(base.prisma as never, mentions as never), mentions };
    };

    it("resolves an answer's keys as the handler in the inbox's school, written with the message @FR-ACA-003.6", async () => {
      const { service, sent, mentions } = withMentions(stub());
      await service.send(admin, 'I1', ' Revisa MAT7-12 ');
      expect(mentions.resolveForAuthor).toHaveBeenCalledWith(admin, 'Revisa MAT7-12', 'S1');
      expect(sent).toEqual([
        expect.objectContaining({ body: 'Revisa MAT7-12', mentions: { create: [{ key: 'MAT7-12', assignmentId: 'A1' }] } }),
      ]);
    });

    it('draws the conversation for the reader, so office staff without VIEW_ASSIGNMENTS get what the service returns for them @FR-ACA-003.7', async () => {
      const { service, mentions } = withMentions(stub());
      const detail = await service.get(sofia, 'I1');
      expect(mentions.forReader).toHaveBeenCalledWith(sofia, expect.arrayContaining([expect.objectContaining({ id: 'M1' })]));
      expect(detail.messages.map((m) => m.mentions)).toEqual([[{ key: 'MAT7-12' }], [{ key: 'MAT7-12' }]]);
    });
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
      await expect(service.addHandler(admin, 'S1', 'u-teacher')).rejects.toMatchObject({ status: 400, message: errorText('communication.notInboxUser') });
      const { where } = prisma.user.count.mock.calls[0][0];
      expect(where.role).toEqual({
        name: { notIn: ['ORG_ADMIN', 'ADMIN', 'SYSADMIN'] },
        permissions: { some: { descriptiveId: 'COMMUNICATION_INBOX' } },
      });
    });

    it('is for admins of the school only @FR-COM-004.15', async () => {
      const { service } = setup();
      await expect(service.handlers(sofia, 'S1')).rejects.toMatchObject({ status: 403, message: errorText('communication.handlersAdminsOnly') });
      await expect(service.addHandler(teacher, 'S1', 'u-staff2')).rejects.toMatchObject({ status: 403, message: errorText('communication.handlersAdminsOnly') });
      await expect(service.handlers(foreignAdmin, 'S1')).rejects.toMatchObject({ status: 404, message: errorText('access.schoolNotFound') });
    });
  });

  describe('inviting office staff (FR-COM-004.17)', () => {
    const invite = { firstName: ' Marta ', lastName: 'Ruiz', email: ' Marta.Ruiz@Colegio.test ' };
    beforeEach(() => sendUserInvitation.mockReset());

    it('creates the STAFF account, makes it a handler and emails the invitation @FR-COM-004.17 @BR-COM-004.15', async () => {
      const { service, created, handlers, statuses } = setup();
      const list = await service.inviteStaff(admin, 'S1', invite);
      expect(created).toEqual([
        expect.objectContaining({
          email: 'marta.ruiz@colegio.test',
          firstName: 'Marta',
          lastName: 'Ruiz',
          organizationId: 'org-1',
          roleId: 'role-staff',
          emailVerified: false,
          onboardingStep: 'completed',
        }),
      ]);
      expect(handlers).toContainEqual({ schoolId: 'S1', userId: 'u-new' });
      expect(sendUserInvitation).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'marta.ruiz@colegio.test',
          role: 'staff',
          organizationName: 'Organización 1',
        }),
      );
      expect(statuses).toEqual([{ userId: 'u-new', status: 'SENT' }]);
      expect(list.map((h) => h.userId)).toEqual(['u-staff', 'u-new']);
    });

    it('keeps the account when the email fails, so the admin can resend @BR-COM-004.15', async () => {
      const { service, created, statuses } = setup();
      sendUserInvitation.mockRejectedValueOnce(new Error('smtp down'));
      await service.inviteStaff(admin, 'S1', invite);
      expect(created).toHaveLength(1);
      expect(statuses).toEqual([{ userId: 'u-new', status: 'FAILED', detail: 'smtp down' }]);
    });

    it('adds an existing STAFF account of the organization without inviting it again @BR-COM-004.15', async () => {
      const { service, created } = setup();
      await service.inviteStaff(admin, 'S2', { ...invite, email: 'sofia@colegio.test' });
      expect(created).toEqual([]);
      expect(sendUserInvitation).not.toHaveBeenCalled();
    });

    it('never takes over another account @BR-COM-004.15', async () => {
      const { service, created } = setup();
      await expect(service.inviteStaff(admin, 'S1', { ...invite, email: 'luis@colegio.test' })).rejects.toMatchObject({ status: 409, message: errorText('communication.emailHasOtherRole') });
      await expect(service.inviteStaff(admin, 'S1', { ...invite, email: 'nueva@gmail.test' })).rejects.toMatchObject({ status: 409, message: errorText('communication.emailHasOtherRole') });
      await expect(service.inviteStaff(admin, 'S1', { ...invite, email: 'otra@colegio.test' })).rejects.toMatchObject({ status: 409, message: errorText('communication.emailInOtherOrganization') });
      expect(created).toEqual([]);
    });

    it('is for admins of the school only @FR-COM-004.17', async () => {
      const { service, created } = setup();
      await expect(service.inviteStaff(sofia, 'S1', invite)).rejects.toMatchObject({ status: 403, message: errorText('communication.handlersAdminsOnly') });
      await expect(service.inviteStaff(foreignAdmin, 'S1', invite)).rejects.toMatchObject({ status: 404, message: errorText('access.schoolNotFound') });
      expect(created).toEqual([]);
    });
  });
});
