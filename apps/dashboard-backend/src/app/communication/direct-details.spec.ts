import { noMentions } from './test-mentions';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { DirectService } from './direct.service';

/**
 * COM-006 FR .7, BR .5: what the Detalles panel and the rows read: `counterpartLabel`, `startedBy`,
 * `startedAt`, `messageCount` and `studentCourses`.
 */
const user = (userId: string, role: string) => ({ userId, role, organizationId: 'org-1' }) as never;
const teacher = user('u-teacher', 'TEACHER');
const admin = user('u-admin', 'ORG_ADMIN');
const parent = user('u-parent', 'PARENT');
const person = (id: string) => ({ id, name: id, firstName: id, lastName: '' });

const baseConversation = (over: Record<string, unknown> = {}) => ({
  id: 'D1',
  organizationId: 'org-1',
  kind: 'TEACHER',
  staffUserId: 'u-teacher',
  parentUserId: 'u-parent',
  studentId: 'st-1',
  schoolId: null,
  subject: null,
  status: 'OPEN',
  assigneeUserId: null,
  startedById: 'u-parent',
  staffLastReadAt: null,
  parentLastReadAt: null,
  lastMessageAt: new Date('2026-12-01T10:00:00Z'),
  createdAt: new Date('2026-11-30T09:00:00Z'),
  staffUser: person('u-teacher'),
  parentUser: person('u-parent'),
  school: null,
  category: null,
  student: {
    id: 'st-1',
    firstName: 'Sofía',
    fatherName: 'Herrera',
    schoolId: 'S1',
    school: { name: 'Colegio San José' },
    classGroup: { name: '6.° A', teacherId: 'T1' },
  },
  messages: [{ body: 'Hola', senderId: 'u-parent', createdAt: new Date('2026-12-01T10:00:00Z') }],
  ...over,
});

interface World {
  conversations: Array<ReturnType<typeof baseConversation>>;
  /** What the teacher teaches the child, for the parent's label. */
  taught?: Array<{ name: string; teacherId: string; enrollments: Array<{ studentId: string }> }>;
  /** The calling teacher's courses with the student, for `studentCourses`. */
  mine?: string[];
  messageCount?: number;
  firstSender?: string | null;
}

function setup(w: World) {
  const prisma = {
    teacher: {
      findMany: jest.fn(async () => [{ id: 'T1', userId: 'u-teacher', organizationId: 'org-1' }]),
      findFirst: jest.fn(async () => ({ officeHours: null })),
    },
    course: {
      findMany: jest.fn(async (args: { where: { teacher?: unknown; teacherId?: unknown } }) =>
        args.where.teacher ? (w.mine ?? []).map((name) => ({ name })) : (w.taught ?? []),
      ),
    },
    student: { count: jest.fn(async () => 1), findFirst: jest.fn(async () => null) },
    schoolInboxHandler: { count: jest.fn(async () => 1) },
    directConversation: {
      findMany: jest.fn(async () => w.conversations),
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) => w.conversations.find((c) => c.id === where.id) ?? null),
      update: jest.fn(async () => ({})),
    },
    directMessage: {
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => w.messageCount ?? 0),
      findFirst: jest.fn(async () => (w.firstSender ? { senderId: w.firstSender } : null)),
    },
    directConversationReport: { count: jest.fn(async () => 0) },
  };
  return { service: new DirectService(prisma as never, noMentions), prisma };
}

describe('counterpart label (COM-006 BR .5)', () => {
  const taught = [
    { name: 'Ciencias', teacherId: 'T1', enrollments: [{ studentId: 'st-1' }] },
    { name: 'Matemáticas', teacherId: 'T1', enrollments: [{ studentId: 'st-1' }] },
  ];

  it('tells a parent the homeroom first, then the courses the teacher teaches the child @BR-COM-006.5', async () => {
    const { service } = setup({ conversations: [baseConversation()], taught });
    const [row] = await service.list(parent);
    expect(row.counterpartLabel).toBe('Consejero/a de 6.° A, Ciencias, Matemáticas');
    const detail = await service.get(parent, 'D1');
    expect(detail.counterpartLabel).toBe('Consejero/a de 6.° A, Ciencias, Matemáticas');
  });

  it('lists only the courses when the teacher is not the homeroom teacher @BR-COM-006.5', async () => {
    const student = { ...baseConversation().student, classGroup: { name: '6.° A', teacherId: 'T9' } };
    const { service } = setup({ conversations: [baseConversation({ student })], taught });
    expect((await service.get(parent, 'D1')).counterpartLabel).toBe('Ciencias, Matemáticas');
  });

  it('is null when the teacher has no course or group with the child @BR-COM-006.5', async () => {
    const student = { ...baseConversation().student, classGroup: null };
    const { service } = setup({ conversations: [baseConversation({ student })], taught: [] });
    expect((await service.get(parent, 'D1')).counterpartLabel).toBeNull();
  });

  it('cuts a long label to 80 characters with an ellipsis @BR-COM-006.5', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ name: `Asignatura número ${i}`, teacherId: 'T1', enrollments: [{ studentId: 'st-1' }] }));
    const { service } = setup({ conversations: [baseConversation()], taught: many });
    const label = (await service.get(parent, 'D1')).counterpartLabel as string;
    expect(label).toHaveLength(80);
    expect(label.endsWith('…')).toBe(true);
  });

  it("tells staff the guardian's school @BR-COM-006.5", async () => {
    const { service } = setup({ conversations: [baseConversation()] });
    expect((await service.list(teacher))[0].counterpartLabel).toBe('Acudiente · Colegio San José');
    expect((await service.get(teacher, 'D1')).counterpartLabel).toBe('Acudiente · Colegio San José');
    const noChild = baseConversation({ studentId: null, student: null });
    expect((await setup({ conversations: [noChild] }).service.get(teacher, 'D1')).counterpartLabel).toBe('Acudiente');
  });

  it("gives a parent's inbox conversation its category, and no handler @BR-COM-006.5 @BR-COM-006.2", async () => {
    const inbox = baseConversation({
      kind: 'SCHOOL_INBOX',
      staffUserId: null,
      staffUser: null,
      schoolId: 'S1',
      subject: 'Certificado',
      school: { id: 'S1', name: 'Colegio San José', logo: null, primaryColor: null },
      category: { name: 'Documentos' },
    });
    const { service, prisma } = setup({ conversations: [inbox] });
    expect((await service.list(parent))[0].counterpartLabel).toBe('Documentos');
    expect(prisma.teacher.findMany).not.toHaveBeenCalled();
    const noCategory = { ...inbox, category: null };
    expect((await setup({ conversations: [noCategory] }).service.get(parent, 'D1')).counterpartLabel).toBeNull();
  });

  it('runs the same queries for 1 row and for 50, without per-row lookups @BR-COM-006.5', async () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => baseConversation({ id: `D${i}`, staffUserId: `u-teacher`, studentId: `st-${i}`, student: { ...baseConversation().student, id: `st-${i}` } }));
    const one = setup({ conversations: rows(1), taught });
    await one.service.list(parent);
    const fifty = setup({ conversations: rows(50), taught });
    const list = await fifty.service.list(parent);
    expect(list).toHaveLength(50);
    expect(fifty.prisma.teacher.findMany).toHaveBeenCalledTimes(one.prisma.teacher.findMany.mock.calls.length);
    expect(fifty.prisma.course.findMany).toHaveBeenCalledTimes(one.prisma.course.findMany.mock.calls.length);
    expect(fifty.prisma.course.findMany).toHaveBeenCalledTimes(1);
  });
});

describe('who started it (COM-006 FR .7)', () => {
  it('compares the starter with the caller @FR-COM-006.7', async () => {
    const { service } = setup({ conversations: [baseConversation({ startedById: 'u-parent' })] });
    const asParent = await service.get(parent, 'D1');
    const asTeacher = await service.get(teacher, 'D1');
    expect(asParent.startedBy).toBe('ME');
    expect(asTeacher.startedBy).toBe('COUNTERPART');
    expect(asParent.startedAt).toBe('2026-11-30T09:00:00.000Z');
  });

  it('falls back to the first message for rows from before startedById @FR-COM-006.7', async () => {
    const legacy = baseConversation({ startedById: null });
    const byTeacher = setup({ conversations: [legacy], firstSender: 'u-teacher' });
    expect((await byTeacher.service.get(teacher, 'D1')).startedBy).toBe('ME');
    expect((await byTeacher.service.get(parent, 'D1')).startedBy).toBe('COUNTERPART');
    expect(byTeacher.prisma.directMessage.findFirst).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { createdAt: 'asc' } }));
    const empty = setup({ conversations: [legacy], firstSender: null });
    expect((await empty.service.get(teacher, 'D1')).startedBy).toBe('ME');
    expect((await empty.service.get(parent, 'D1')).startedBy).toBe('COUNTERPART');
  });

  it('asks for the first message only when startedById is missing @FR-COM-006.7', async () => {
    const { service, prisma } = setup({ conversations: [baseConversation()] });
    await service.get(parent, 'D1');
    expect(prisma.directMessage.findFirst).not.toHaveBeenCalled();
  });

  it("says a school's staff opened an inbox conversation without naming the handler @BR-COM-006.2", async () => {
    const inbox = baseConversation({
      kind: 'SCHOOL_INBOX',
      staffUserId: null,
      staffUser: null,
      schoolId: 'S1',
      startedById: 'u-handler',
      school: { id: 'S1', name: 'Colegio San José', logo: null, primaryColor: null },
    });
    const { service } = setup({ conversations: [inbox] });
    const detail = await service.get(parent, 'D1');
    expect(detail.startedBy).toBe('COUNTERPART');
    expect(JSON.stringify(detail)).not.toContain('u-handler');
  });
});

describe('message count and the staff\'s courses (COM-006 FR .7)', () => {
  it('counts every message, not just the ones the page carries @FR-COM-006.7', async () => {
    const { service } = setup({ conversations: [baseConversation()], messageCount: 512 });
    const detail = await service.get(parent, 'D1');
    expect(detail.messageCount).toBe(512);
    expect(detail.messages).toHaveLength(0);
  });

  it('gives a teacher the courses they teach the student, and nobody else @FR-COM-006.7', async () => {
    const w = { conversations: [baseConversation({ startedById: 'u-teacher' })], mine: ['Ciencias', 'Matemáticas'] };
    expect((await setup(w).service.get(teacher, 'D1')).studentCourses).toEqual(['Ciencias', 'Matemáticas']);
    // A parent in the same conversation, and an admin who holds it as staff, get none.
    const asParent = setup(w);
    expect((await asParent.service.get(parent, 'D1')).studentCourses).toEqual([]);
    const adminConversation = baseConversation({ staffUserId: 'u-admin', staffUser: person('u-admin') });
    const asAdmin = setup({ conversations: [adminConversation], mine: ['Ciencias'] });
    expect((await asAdmin.service.get(admin, 'D1')).studentCourses).toEqual([]);
    expect(asAdmin.prisma.course.findMany).not.toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ teacher: expect.anything() }) }));
  });

  it('reads the teacher\'s courses in one query, active enrollments only @FR-COM-006.7', async () => {
    const { service, prisma } = setup({ conversations: [baseConversation()], mine: ['Ciencias'] });
    await service.get(teacher, 'D1');
    const own = prisma.course.findMany.mock.calls.filter(([a]) => 'teacher' in a.where);
    expect(own).toHaveLength(1);
    expect(own[0][0]).toMatchObject({ where: { teacher: { userId: 'u-teacher' }, enrollments: { some: { excluded: false, studentId: 'st-1' } } } });
  });

  it('has no courses for a conversation without a child @FR-COM-006.7', async () => {
    const { service } = setup({ conversations: [baseConversation({ studentId: null, student: null })], mine: ['Ciencias'] });
    expect((await service.get(teacher, 'D1')).studentCourses).toEqual([]);
  });
});
