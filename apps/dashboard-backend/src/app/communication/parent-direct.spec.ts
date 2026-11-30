import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { NO_STUDENTS_DIRECT } from './communication-access';
import {
  CONVERSATION_CLOSED,
  DirectService,
  EMPTY_MESSAGE,
  PARENTS_ONLY,
  STUDENT_NOT_FOUND,
  TEACHER_NOT_REACHABLE,
} from './direct.service';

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
  const state = { active: true, linked: true, taught: new Set(['T-luis', 'T-marta']) };
  const conversations: Array<Record<string, unknown>> = [];
  const messages: Array<Record<string, unknown>> = [];
  const studentOk = () => state.active && state.linked;

  const prisma = {
    student: {
      findFirst: jest.fn(async ({ where }) => {
        const id = where.AND[0].id;
        return id === 'st-1' && mentionsParent(where) && studentOk()
          ? { id: 'st-1', organizationId: 'org-1', classGroupId: 'G7A' }
          : null;
      }),
      count: jest.fn(async ({ where }) => {
        if (where.AND[0].id !== 'st-1') return 0;
        if (mentionsParent(where) && !studentOk()) return 0;
        return teacherIds(where).some((t) => state.taught.has(t)) ? 1 : 0;
      }),
    },
    teacher: {
      findFirst: jest.fn(async ({ where }) =>
        where.organizationId === 'org-1' && TEACHERS[where.userId] ? { id: TEACHERS[where.userId] } : null,
      ),
      findMany: jest.fn(async () => [
        { user: person('u-luis'), courses: [{ name: 'Matemáticas' }], classGroups: [] },
        { user: person('u-marta'), courses: [], classGroups: [{ name: '7°A' }] },
      ]),
    },
    directConversation: {
      findFirst: jest.fn(async ({ where }) => {
        if (where.OR) {
          const [asStaff, asParent] = where.OR as Array<Record<string, string>>;
          const c = conversations.find(
            (x) =>
              x['id'] === where.id &&
              (x['staffUserId'] === asStaff['staffUserId'] || x['parentUserId'] === asParent['parentUserId']),
          );
          return c
            ? {
                ...c,
                staffUser: person(c['staffUserId'] as string),
                parentUser: person(c['parentUserId'] as string),
                student: null,
                messages: [],
              }
            : null;
        }
        return (
          conversations.find(
            (x) =>
              x['staffUserId'] === where.staffUserId &&
              x['parentUserId'] === where.parentUserId &&
              x['studentId'] === where.studentId,
          ) ?? null
        );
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
    },
    directMessage: {
      create: jest.fn((args) => args),
      findMany: jest.fn(async () => []),
    },
    directConversationReport: { count: jest.fn(async () => 0) },
    $transaction: jest.fn(async (ops: Array<{ data: Record<string, unknown> }>) => {
      messages.push(ops[0].data);
      return [{ id: `M${messages.length}`, createdAt: new Date() }, {}];
    }),
  };
  return { service: new DirectService(prisma as never), prisma, state, conversations, messages };
}

const start = { teacherUserId: 'u-luis', studentId: 'st-1', body: '¿Puedo hablar sobre la última prueba?' };

describe('DirectService: parent writes to a teacher (COM-004-S01)', () => {
  it("lists the child's course teachers and homeroom teacher @FR-COM-004.1 @BR-COM-004.1", async () => {
    const { service, prisma } = setup();
    await expect(service.teachers(paula, 'st-1')).resolves.toEqual([
      { userId: 'u-luis', name: 'u-luis', courses: ['Matemáticas'], homeroomOf: null },
      { userId: 'u-marta', name: 'u-marta', courses: [], homeroomOf: '7°A' },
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
    await expect(service.teachers(paula, 'st-9')).rejects.toThrow(new NotFoundException(STUDENT_NOT_FOUND));
    await expect(service.teachers(otherParent, 'st-1')).rejects.toThrow(new NotFoundException(STUDENT_NOT_FOUND));
    state.active = false;
    await expect(service.teachers(paula, 'st-1')).rejects.toThrow(new NotFoundException(STUDENT_NOT_FOUND));
  });

  it('is only for parents @BR-COM-004.2 @BR-COM-003.7', async () => {
    const { service } = setup();
    await expect(service.teachers(ana, 'st-1')).rejects.toThrow(new ForbiddenException(NO_STUDENTS_DIRECT));
    await expect(service.teachers(luis, 'st-1')).rejects.toThrow(new ForbiddenException(PARENTS_ONLY));
    await expect(service.startWithTeacher(luis, start)).rejects.toThrow(new ForbiddenException(PARENTS_ONLY));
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
    await expect(service.startWithTeacher(paula, { ...start, teacherUserId: 'u-omar' })).rejects.toThrow(
      new ForbiddenException(TEACHER_NOT_REACHABLE),
    );
    await expect(service.startWithTeacher(paula, { ...start, teacherUserId: 'u-unknown' })).rejects.toThrow(
      new ForbiddenException(TEACHER_NOT_REACHABLE),
    );
    await expect(service.startWithTeacher(paula, { ...start, studentId: 'st-9' })).rejects.toThrow(
      new NotFoundException(STUDENT_NOT_FOUND),
    );
    await expect(service.startWithTeacher(paula, { ...start, body: '   ' })).rejects.toThrow(
      new BadRequestException(EMPTY_MESSAGE),
    );
    expect(conversations).toEqual([]);
  });

  it('closes the conversation for both sides when the teacher stops teaching the child, and reopens it @FR-COM-004.4 @BR-COM-004.11', async () => {
    const { service, state } = setup();
    const { id } = await service.startWithTeacher(paula, start);

    state.taught.delete('T-luis');
    await expect(service.get(paula, id)).resolves.toMatchObject({ open: false });
    await expect(service.get(luis, id)).resolves.toMatchObject({ open: false, side: 'STAFF' });
    await expect(service.send(paula, id, { body: 'Hola' })).rejects.toThrow(
      new ForbiddenException(CONVERSATION_CLOSED),
    );
    await expect(service.send(luis, id, { body: 'Hola' })).rejects.toThrow(new ForbiddenException(CONVERSATION_CLOSED));

    state.taught.add('T-luis');
    await expect(service.send(paula, id, { body: 'Hola' })).resolves.toMatchObject({ id: expect.any(String) });
  });

  it('closes it when the child is no longer active or linked @BR-COM-004.11', async () => {
    const { service, state } = setup();
    const { id } = await service.startWithTeacher(paula, start);
    state.linked = false;
    await expect(service.send(luis, id, { body: 'Hola' })).rejects.toThrow(new ForbiddenException(CONVERSATION_CLOSED));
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
