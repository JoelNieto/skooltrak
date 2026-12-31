import { errorText } from '@/auth/errors';
import { noMentions } from './test-mentions';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { SCHOOL_STAFF } from '@/shared';
import { DirectService } from './direct.service';

/**
 * COM-004-S01: a parent writes to a child's teacher. Paula (u-parent) is linked to Ana (st-1, org-1).
 * Luis (T-luis) teaches one of Ana's courses, Marta (T-marta) is her homeroom teacher, and Omar
 * (T-omar) teaches neither.
 */
const user = (userId: string, role: string, organizationId: string | null = 'org-1') =>
  ({ userId, role, organizationId }) as never;
const paula = user('u-parent', 'PARENT', null);
const otherParent = user('u-other', 'PARENT', 'org-2');
const luis = user('u-luis', 'TEACHER');
const ana = user('u-student', 'STUDENT');

const TEACHERS: Record<string, string> = { 'u-luis': 'T-luis', 'u-marta': 'T-marta', 'u-omar': 'T-omar' };
const person = (id: string) => ({ id, name: id, firstName: id, lastName: '' });

/** Every `teacherId` string found anywhere in a Prisma `where`. */
function teacherIds(where: unknown, out: string[] = []): string[] {
  if (Array.isArray(where)) where.forEach((w) => teacherIds(w, out));
  else if (where && typeof where === 'object') {
    for (const [k, v] of Object.entries(where)) {
      if (k === 'teacherId' && typeof v === 'string') out.push(v);
      else teacherIds(v, out);
    }
  }
  return out;
}
const mentionsParent = (where: unknown) => JSON.stringify(where).includes('"userId":"u-parent"');

function setup() {
  const state = {
    active: true,
    linked: true,
    taught: new Set(['T-luis', 'T-marta']),
    handlers: 1,
    // COM-004-S07: teacher preferences, by user id.
    accepts: {} as Record<string, boolean>,
    hours: {} as Record<string, string | null>,
  };
  const conversations: Array<Record<string, unknown>> = [];
  const events: Array<Record<string, unknown>> = [];
  const messages: Array<Record<string, unknown>> = [];
  const studentOk = () => state.active && state.linked;

  const prisma = {
    student: {
      findFirst: jest.fn(async ({ where }) => {
        const id = where.AND[0].id;
        return id === 'st-1' && mentionsParent(where) && studentOk()
          ? { id: 'st-1', organizationId: 'org-1', classGroupId: 'G7A', schoolId: 'S1' }
          : null;
      }),
      count: jest.fn(async ({ where }) => {
        // COM-004 BR .11, inbox: an active linked child in the school.
        if (where.AND[0].schoolId)
          return where.AND[0].schoolId === 'S1' && mentionsParent(where) && studentOk() ? 1 : 0;
        if (where.AND[0].id !== 'st-1') return 0;
        if (mentionsParent(where) && !studentOk()) return 0;
        return teacherIds(where).some((t) => state.taught.has(t)) ? 1 : 0;
      }),
    },
    teacher: {
      findFirst: jest.fn(async ({ where }) =>
        where.organizationId === 'org-1' && TEACHERS[where.userId]
          ? {
              id: TEACHERS[where.userId],
              acceptsParentMessages: state.accepts[where.userId] ?? true,
              officeHours: state.hours[where.userId] ?? null,
            }
          : null,
      ),
      update: jest.fn(async ({ where, data }) => {
        const userId = Object.keys(TEACHERS).find((k) => TEACHERS[k] === where.id) as string;
        if (data.acceptsParentMessages !== undefined) state.accepts[userId] = data.acceptsParentMessages;
        if (data.officeHours !== undefined) state.hours[userId] = data.officeHours;
        return { acceptsParentMessages: state.accepts[userId] ?? true, officeHours: state.hours[userId] ?? null };
      }),
      findMany: jest.fn(async () => [
        { user: person('u-luis'), courses: [{ name: 'Matemáticas' }], classGroups: [] },
        { user: person('u-marta'), courses: [], classGroups: [{ name: '7°A' }] },
      ]),
    },
    course: { findMany: jest.fn(async () => []) },
    directConversation: {
      findFirst: jest.fn(async ({ where }) => {
        if (where.OR) {
          const [asStaff, asParent] = where.OR as Array<Record<string, string>>;
          const c = conversations.find(
            (x) =>
              x['id'] === where.id &&
              (x['staffUserId'] === asStaff['staffUserId'] || x['parentUserId'] === asParent['parentUserId']),
          );
          if (!c) return null;
          const staffUserId = c['staffUserId'] as string | undefined;
          return {
            staffUserId: null,
            schoolId: null,
            ...c,
            staffUser: staffUserId ? person(staffUserId) : null,
            parentUser: person(c['parentUserId'] as string),
            student: null,
            createdAt: new Date('2026-12-01T09:00:00Z'),
            school: c['schoolId'] ? { id: c['schoolId'], name: 'Colegio' } : null,
            messages: [],
          };
        }
        return conversations.find(
          (x) =>
            x['staffUserId'] === where.staffUserId &&
            x['parentUserId'] === where.parentUserId &&
            x['studentId'] === where.studentId,
        )
          ? (() => {
              const c = conversations.find(
                (x) =>
                  x['staffUserId'] === where.staffUserId &&
                  x['parentUserId'] === where.parentUserId &&
                  x['studentId'] === where.studentId,
              ) as Record<string, unknown>;
              return { ...c, _count: { messages: messages.filter((m) => m['conversationId'] === c['id']).length } };
            })()
          : null;
      }),
      create: jest.fn(async ({ data }) => {
        const c = {
          id: `D${conversations.length + 1}`,
          lastMessageAt: new Date(),
          staffLastReadAt: null,
          parentLastReadAt: null,
          ...data,
        };
        conversations.push(c);
        return { id: c.id };
      }),
      update: jest.fn(async () => ({})),
      // COM-004-S04: a parent writing again reopens a resolved inbox conversation.
      updateMany: jest.fn(async ({ where, data }) => {
        const hit = conversations.filter(
          (c) => c['id'] === where.id && c['kind'] === where.kind && c['status'] === where.status,
        );
        hit.forEach((c) => Object.assign(c, data));
        return { count: hit.length };
      }),
    },
    directMessage: {
      create: jest.fn((args) => args),
      count: jest.fn(async ({ where }) => messages.filter((m) => m['conversationId'] === where.conversationId).length),
      findMany: jest.fn(async ({ where }) =>
        messages
          .filter((m) => m['conversationId'] === where.conversationId)
          .map((m, i) => ({ id: `M${i}`, ...m, sender: person(m['senderId'] as string), createdAt: new Date() }))
          .reverse(),
      ),
    },
    school: {
      findFirst: jest.fn(async ({ where }) =>
        where.id === 'S1' && state.handlers > 0 ? { id: 'S1', name: 'Colegio' } : null,
      ),
    },
    schoolInboxHandler: {
      // A handler row for the school; u-gone used to handle it.
      count: jest.fn(async ({ where }) => (where.userId === 'u-gone' ? 0 : state.handlers)),
    },
    // COM-004-S06: S1's categories. K1 "Pagos" (no default), K2 "Transporte" → u-staff, K3 inactive, K4 → u-gone.
    schoolInboxCategory: {
      count: jest.fn(async () => 4),
      createMany: jest.fn(),
      findMany: jest.fn(async () => [
        { id: 'K1', name: 'Pagos' },
        { id: 'K2', name: 'Transporte' },
      ]),
      findFirst: jest.fn(async ({ where }) => {
        const all: Record<string, { active: boolean; defaultAssigneeUserId: string | null }> = {
          K1: { active: true, defaultAssigneeUserId: null },
          K2: { active: true, defaultAssigneeUserId: 'u-staff' },
          K3: { active: false, defaultAssigneeUserId: null },
          K4: { active: true, defaultAssigneeUserId: 'u-gone' },
        };
        const c = all[where.id];
        return c && where.schoolId === 'S1' && c.active === where.active
          ? { id: where.id, defaultAssigneeUserId: c.defaultAssigneeUserId }
          : null;
      }),
    },
    directConversationReport: { count: jest.fn(async () => 0) },
    directInboxEvent: { create: jest.fn(async ({ data }) => events.push(data)) },
    $transaction: jest.fn(async (ops: Array<{ data: Record<string, unknown> }>) => {
      messages.push(ops[0].data);
      return [{ id: `M${messages.length}`, createdAt: new Date() }, {}];
    }),
  };
  return { service: new DirectService(prisma as never, noMentions), prisma, state, conversations, messages, events };
}

const start = { teacherUserId: 'u-luis', studentId: 'st-1', body: '¿Puedo hablar sobre la última prueba?' };

describe('DirectService: parent writes to a teacher (COM-004-S01)', () => {
  it("lists the child's course teachers and homeroom teacher @FR-COM-004.1 @BR-COM-004.1", async () => {
    const { service, prisma } = setup();
    await expect(service.teachers(paula, 'st-1')).resolves.toEqual([
      { userId: 'u-luis', name: 'u-luis', courses: ['Matemáticas'], homeroomOf: null, officeHours: null, imageUrl: null, color: null },
      { userId: 'u-marta', name: 'u-marta', courses: [], homeroomOf: '7°A', officeHours: null, imageUrl: null, color: null },
    ]);
    const [[{ where }]] = prisma.teacher.findMany.mock.calls as unknown as [[{ where: { OR: unknown[] } }]];
    expect(where).toMatchObject({ organizationId: 'org-1', userId: { not: null } });
    expect(where.OR).toEqual([
      { courses: { some: { enrollments: { some: { studentId: 'st-1', excluded: false } } } } },
      { classGroups: { some: { id: 'G7A' } } },
    ]);
  });

  it('hides children the parent is not linked to, or who are not active @BR-COM-004.1', async () => {
    const { service, state } = setup();
    await expect(service.teachers(paula, 'st-9')).rejects.toMatchObject({ status: 404, message: errorText('auth.studentNotFound') });
    await expect(service.teachers(otherParent, 'st-1')).rejects.toMatchObject({ status: 404, message: errorText('auth.studentNotFound') });
    state.active = false;
    await expect(service.teachers(paula, 'st-1')).rejects.toMatchObject({ status: 404, message: errorText('auth.studentNotFound') });
  });

  it('is only for parents @BR-COM-004.2 @BR-COM-003.7', async () => {
    const { service } = setup();
    await expect(service.teachers(ana, 'st-1')).rejects.toMatchObject({ status: 403, message: errorText('communication.noStudentsDirect') });
    await expect(service.teachers(luis, 'st-1')).rejects.toMatchObject({ status: 403, message: errorText('communication.guardiansOnly') });
    await expect(service.startWithTeacher(luis, start)).rejects.toMatchObject({ status: 403, message: errorText('communication.guardiansOnly') });
  });

  it('starts the conversation about the child, with the first message @FR-COM-004.2', async () => {
    const { service, conversations, messages } = setup();
    const detail = await service.startWithTeacher(paula, start);
    expect(conversations).toEqual([
      expect.objectContaining({
        organizationId: 'org-1',
        staffUserId: 'u-luis',
        parentUserId: 'u-parent',
        studentId: 'st-1',
        startedById: 'u-parent',
      }),
    ]);
    expect(messages).toEqual([
      expect.objectContaining({ conversationId: 'D1', senderId: 'u-parent', body: start.body }),
    ]);
    expect(detail).toMatchObject({ id: 'D1', side: 'PARENT', open: true });
  });

  it('reopens the existing conversation, also one the teacher started @FR-COM-004.2 @BR-COM-004.3', async () => {
    const { service, conversations, messages } = setup();
    conversations.push({
      id: 'D1',
      organizationId: 'org-1',
      staffUserId: 'u-luis',
      parentUserId: 'u-parent',
      studentId: 'st-1',
      startedById: 'u-luis',
      lastMessageAt: new Date(),
      staffLastReadAt: null,
      parentLastReadAt: null,
    });
    await service.startWithTeacher(paula, start);
    await service.startWithTeacher(paula, { ...start, body: 'Gracias' });
    expect(conversations).toHaveLength(1);
    expect(messages.map((m) => m['body'])).toEqual([start.body, 'Gracias']);
  });

  it('refuses teachers who do not teach the child, and empty messages @BR-COM-004.1 @BR-COM-004.3', async () => {
    const { service, conversations } = setup();
    await expect(service.startWithTeacher(paula, { ...start, teacherUserId: 'u-omar' })).rejects.toMatchObject({ status: 403, message: errorText('communication.teacherNotReachable') });
    await expect(service.startWithTeacher(paula, { ...start, teacherUserId: 'u-unknown' })).rejects.toMatchObject({ status: 403, message: errorText('communication.teacherNotReachable') });
    await expect(service.startWithTeacher(paula, { ...start, studentId: 'st-9' })).rejects.toMatchObject({ status: 404, message: errorText('auth.studentNotFound') });
    await expect(service.startWithTeacher(paula, { ...start, body: '   ' })).rejects.toMatchObject({ status: 400, message: errorText('communication.emptyMessage') });
    expect(conversations).toEqual([]);
  });

  it('closes the conversation for both sides when the teacher stops teaching the child, and reopens it @FR-COM-004.4 @BR-COM-004.11', async () => {
    const { service, state } = setup();
    const { id } = await service.startWithTeacher(paula, start);

    state.taught.delete('T-luis');
    await expect(service.get(paula, id)).resolves.toMatchObject({ open: false });
    await expect(service.get(luis, id)).resolves.toMatchObject({ open: false, side: 'STAFF' });
    await expect(service.send(paula, id, { body: 'Hola' })).rejects.toMatchObject({ status: 403, message: errorText('communication.conversationClosed') });
    await expect(service.send(luis, id, { body: 'Hola' })).rejects.toMatchObject({ status: 403, message: errorText('communication.conversationClosed') });

    state.taught.add('T-luis');
    await expect(service.send(paula, id, { body: 'Hola' })).resolves.toMatchObject({ id: expect.any(String) });
  });

  it('closes it when the child is no longer active or linked @BR-COM-004.11', async () => {
    const { service, state } = setup();
    const { id } = await service.startWithTeacher(paula, start);
    state.linked = false;
    await expect(service.send(luis, id, { body: 'Hola' })).rejects.toMatchObject({ status: 403, message: errorText('communication.conversationClosed') });
    state.linked = true;
    state.active = false;
    await expect(service.get(luis, id)).resolves.toMatchObject({ open: false });
  });

  it("uses the teacher's own reach for conversations the teacher started @BR-COM-004.11", async () => {
    const { service, prisma, conversations } = setup();
    conversations.push({
      id: 'D1',
      organizationId: 'org-1',
      staffUserId: 'u-luis',
      parentUserId: 'u-parent',
      studentId: 'st-1',
      startedById: 'u-luis',
      lastMessageAt: new Date(),
      staffLastReadAt: null,
      parentLastReadAt: null,
    });
    await service.get(luis, 'D1');
    const calls = prisma.student.count.mock.calls;
    const openCheck = calls[calls.length - 1][0].where;
    // BR .1 (teaches or counsels the child) or BR-COM-003.8 (the teacher's courses and related groups).
    expect(openCheck.AND[2].OR).toHaveLength(2);
  });
});

const ask = {
  studentId: 'st-1',
  categoryId: 'K1',
  subject: 'Certificado de notas',
  body: '¿Me envían el certificado de Ana?',
};

describe('DirectService: parent writes to the school inbox (COM-004-S02)', () => {
  it("offers the child's school once it has a handler @FR-COM-004.7 @BR-COM-004.4", async () => {
    const { service, state } = setup();
    await expect(service.inboxSchools(paula, 'st-1')).resolves.toEqual([
      {
        id: 'S1',
        name: 'Colegio',
        logoUrl: null,
        primaryColor: null,
        categories: [
          { id: 'K1', name: 'Pagos' },
          { id: 'K2', name: 'Transporte' },
        ],
      },
    ]);
    state.handlers = 0;
    await expect(service.inboxSchools(paula, 'st-1')).resolves.toEqual([]);
    await expect(service.startInbox(paula, ask)).rejects.toMatchObject({ status: 403, message: errorText('communication.inboxUnavailable') });
  });

  it('starts a new conversation with the school for every question @FR-COM-004.7 @BR-COM-004.5', async () => {
    const { service, conversations, messages } = setup();
    const detail = await service.startInbox(paula, ask);
    await service.startInbox(paula, { ...ask, subject: 'Horario de diciembre' });
    expect(conversations).toEqual([
      expect.objectContaining({
        kind: 'SCHOOL_INBOX',
        organizationId: 'org-1',
        schoolId: 'S1',
        subject: 'Certificado de notas',
        parentUserId: 'u-parent',
        studentId: 'st-1',
        startedById: 'u-parent',
      }),
      expect.objectContaining({ subject: 'Horario de diciembre' }),
    ]);
    expect(conversations[0]).not.toHaveProperty('staffUserId');
    expect(messages[0]).toMatchObject({ conversationId: 'D1', senderId: 'u-parent', body: ask.body });
    expect(detail).toMatchObject({
      kind: 'SCHOOL_INBOX',
      counterpart: SCHOOL_STAFF,
      subject: 'Certificado de notas',
      side: 'PARENT',
      open: true,
    });
  });

  it('checks the child, the subject and the message @BR-COM-004.4 @BR-COM-004.5', async () => {
    const { service, conversations } = setup();
    await expect(service.startInbox(paula, { ...ask, studentId: 'st-9' })).rejects.toMatchObject({ status: 404, message: errorText('auth.studentNotFound') });
    await expect(service.startInbox(otherParent, ask)).rejects.toMatchObject({ status: 404, message: errorText('auth.studentNotFound') });
    await expect(service.startInbox(paula, { ...ask, subject: ' ab ' })).rejects.toMatchObject({ status: 400, message: errorText('communication.subjectLength', { min: 3, max: 120 }) });
    await expect(service.startInbox(paula, { ...ask, subject: 'x'.repeat(121) })).rejects.toMatchObject({ status: 400, message: errorText('communication.subjectLength', { min: 3, max: 120 }) });
    await expect(service.startInbox(paula, { ...ask, body: ' ' })).rejects.toMatchObject({ status: 400, message: errorText('communication.emptyMessage') });
    await expect(service.startInbox(luis, ask)).rejects.toMatchObject({ status: 403, message: errorText('communication.guardiansOnly') });
    expect(conversations).toEqual([]);
  });

  it('never shows the parent who answered @BR-COM-004.14', async () => {
    const { service, messages } = setup();
    const { id } = await service.startInbox(paula, ask);
    messages.push({ conversationId: id, senderId: 'u-staff', body: 'Se lo enviamos mañana.' });
    const detail = await service.get(paula, id);
    expect(detail.messages.map((m) => [m.body, m.sender, m.mine])).toEqual([
      [ask.body, { id: 'u-parent', name: 'u-parent', imageUrl: null, color: null }, true],
      ['Se lo enviamos mañana.', SCHOOL_STAFF, false],
    ]);
    expect(JSON.stringify(detail)).not.toContain('u-staff');
  });

  it('closes it for the parent once they have no active child in the school @BR-COM-004.11', async () => {
    const { service, state } = setup();
    const { id } = await service.startInbox(paula, ask);
    state.active = false;
    await expect(service.get(paula, id)).resolves.toMatchObject({ open: false });
    await expect(service.send(paula, id, { body: 'Hola' })).rejects.toMatchObject({ status: 403, message: errorText('communication.conversationClosed') });
  });

  it('shows the parent Recibido, En atención or Resuelto @FR-COM-004.8', async () => {
    const { service, conversations } = setup();
    const { id } = await service.startInbox(paula, ask);
    expect((await service.get(paula, id)).inboxStatus).toBe('RECEIVED');
    Object.assign(conversations[0], { assigneeUserId: 'u-staff', status: 'OPEN' });
    expect((await service.get(paula, id)).inboxStatus).toBe('IN_PROGRESS');
    Object.assign(conversations[0], { status: 'RESOLVED' });
    const detail = await service.get(paula, id);
    expect(detail.inboxStatus).toBe('RESOLVED');
    // Never who: the status says nothing about the assignee.
    expect(JSON.stringify(detail)).not.toContain('u-staff');
  });

  it('reopens a resolved conversation when the parent writes again, keeping the assignee @BR-COM-004.9', async () => {
    const { service, conversations, events } = setup();
    const { id } = await service.startInbox(paula, ask);
    Object.assign(conversations[0], {
      assigneeUserId: 'u-staff',
      status: 'RESOLVED',
      resolvedAt: new Date(),
      resolvedById: 'u-staff',
    });
    await service.send(paula, id, { body: 'Una cosa más…' });
    expect(conversations[0]).toMatchObject({
      status: 'OPEN',
      resolvedAt: null,
      resolvedById: null,
      assigneeUserId: 'u-staff',
    });
    expect(events).toEqual([{ conversationId: id, type: 'REOPENED', actorId: 'u-parent' }]);
  });

  it('leaves teacher conversations without an inbox status @FR-COM-004.8', async () => {
    const { service } = setup();
    expect((await service.startWithTeacher(paula, start)).inboxStatus).toBeNull();
  });

  it('needs an active category of the school @FR-COM-004.7 @BR-COM-004.13', async () => {
    const { service, conversations } = setup();
    for (const categoryId of ['K3', 'nope', '']) {
      await expect(service.startInbox(paula, { ...ask, categoryId })).rejects.toMatchObject({ status: 400, message: errorText('communication.categoryRequired') });
    }
    expect(conversations).toEqual([]);
    await service.startInbox(paula, ask);
    expect(conversations[0]).toMatchObject({ categoryId: 'K1', assigneeUserId: null });
  });

  it("goes straight to the category's default assignee, while they still handle the school @BR-COM-004.13", async () => {
    const { service, conversations, events } = setup();
    const detail = await service.startInbox(paula, { ...ask, categoryId: 'K2' });
    expect(conversations[0]).toMatchObject({ categoryId: 'K2', assigneeUserId: 'u-staff' });
    expect(events).toEqual([{ conversationId: 'D1', type: 'ASSIGNED', assigneeUserId: 'u-staff' }]);
    // The parent sees "En atención", never who.
    expect(detail.inboxStatus).toBe('IN_PROGRESS');
    expect(JSON.stringify(detail)).not.toContain('u-staff');

    await service.startInbox(paula, { ...ask, categoryId: 'K4' });
    expect(conversations[1]).toMatchObject({ categoryId: 'K4', assigneeUserId: null });
  });
});

describe('DirectService: teacher preferences (COM-004-S07)', () => {
  it("hides opted-out teachers from parents and shows the others' office hours @FR-COM-004.1 @FR-COM-004.6 @BR-COM-004.12", async () => {
    const { service, prisma } = setup();
    prisma.teacher.findMany.mockResolvedValueOnce([
      {
        user: person('u-luis'),
        courses: [{ name: 'Matemáticas' }],
        classGroups: [],
        officeHours: 'Lunes a viernes, 7:00–15:00',
      },
    ] as never);
    const teachers = await service.teachers(paula, 'st-1');
    expect(teachers[0].officeHours).toBe('Lunes a viernes, 7:00–15:00');
    const [[{ where }]] = prisma.teacher.findMany.mock.calls as unknown as [[{ where: Record<string, unknown> }]];
    expect(where['acceptsParentMessages']).toBe(true);
  });

  it('refuses new conversations with an opted-out teacher, but lets existing ones go on @BR-COM-004.12', async () => {
    const { service, state, conversations } = setup();
    state.accepts['u-luis'] = false;
    await expect(service.startWithTeacher(paula, start)).rejects.toMatchObject({ status: 403, message: errorText('communication.teacherNotAccepting') });
    expect(conversations).toEqual([]);

    state.accepts['u-luis'] = true;
    await service.startWithTeacher(paula, start);
    state.accepts['u-luis'] = false;
    await expect(service.startWithTeacher(paula, { ...start, body: 'Una pregunta más' })).resolves.toMatchObject({
      id: 'D1',
    });
  });

  it("shows the parent the teacher's office hours in the conversation @FR-COM-004.6", async () => {
    const { service, state } = setup();
    state.hours['u-luis'] = 'Martes y jueves, 13:00–14:00';
    const detail = await service.startWithTeacher(paula, start);
    expect(detail.officeHours).toBe('Martes y jueves, 13:00–14:00');
    // The teacher's own view doesn't need it.
    expect((await service.get(luis, detail.id)).officeHours).toBeNull();
  });

  it('lets teachers read and change their preferences @FR-COM-004.5 @FR-COM-004.6', async () => {
    const { service } = setup();
    await expect(service.preferences(luis)).resolves.toEqual({ acceptsParentMessages: true, officeHours: null });
    await expect(
      service.updatePreferences(luis, { acceptsParentMessages: false, officeHours: '  Lunes, 7:00–8:00  ' }),
    ).resolves.toEqual({ acceptsParentMessages: false, officeHours: 'Lunes, 7:00–8:00' });
    await expect(service.updatePreferences(luis, { officeHours: '' })).resolves.toEqual({
      acceptsParentMessages: false,
      officeHours: null,
    });
    await expect(service.updatePreferences(luis, { officeHours: 'x'.repeat(121) })).rejects.toMatchObject({ status: 400, message: errorText('communication.officeHoursLength', { max: 120 }) });
  });

  it('is for teachers only @FR-COM-004.5', async () => {
    const { service } = setup();
    await expect(service.preferences(paula)).rejects.toMatchObject({ status: 403, message: errorText('communication.teachersOnly') });
    await expect(service.updatePreferences(ana, { acceptsParentMessages: false })).rejects.toMatchObject({ status: 403, message: errorText('communication.teachersOnly') });
  });
});
