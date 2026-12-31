import { errorText } from '@/auth/errors';
import { SCHOOL_STAFF } from '@/shared';
import { noMentions } from './test-mentions';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { StudentPhotoAccessService } from '../profile-photos/student-photo-access.service';
import { colorFromId, DirectAvatarsService } from './direct-avatars';
import { DirectService } from './direct.service';

/**
 * COM-006-S01: avatars in direct messages. The resolver runs for real, over a fake database, with the
 * real student-photo access rules; only signing is faked (`signed:<key>`).
 */

const user = (userId: string, role: string, organizationId: string | null = 'org-1') => ({ userId, role, organizationId }) as never;
const parent = user('u-parent', 'PARENT', null);
const teacher = user('u-teacher', 'TEACHER');
const otherTeacher = user('u-other-teacher', 'TEACHER');
const admin = user('u-admin', 'ORG_ADMIN');
const foreignAdmin = user('u-foreign-admin', 'ORG_ADMIN', 'org-2');
const foreignTeacher = user('u-foreign', 'TEACHER', 'org-2');

const person = (id: string) => ({ id, name: id, firstName: id, lastName: '' });
const PHOTO = 'profile-photos/students/st-1/1.jpg';

interface World {
  consent: 'GRANTED' | 'PENDING' | 'DENIED' | null;
  studentPhoto: string | null;
  users: Record<string, { image: string | null; color: string | null }>;
  teacherPhotos: Record<string, string | null>;
  conversations: Array<Record<string, unknown>>;
  messages: Array<Record<string, unknown>>;
}

function world(overrides: Partial<World> = {}): World {
  return {
    consent: 'PENDING',
    studentPhoto: PHOTO,
    users: {
      'u-teacher': { image: 'https://cdn.example/teacher.png', color: 'hsl(210, 70%, 70%)' },
      'u-parent': { image: 'https://cdn.example/parent.png', color: 'hsl(10, 70%, 70%)' },
      'u-handler': { image: 'https://cdn.example/handler.png', color: 'hsl(90, 70%, 70%)' },
    },
    teacherPhotos: { 'u-teacher': 'profile-photos/teachers/t-1/1.jpg' },
    conversations: [],
    messages: [],
    ...overrides,
  };
}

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
  createdAt: new Date('2026-12-01T09:00:00Z'),
  staffUser: person('u-teacher'),
  parentUser: person('u-parent'),
  school: null,
  category: null,
  student: { id: 'st-1', firstName: 'Sofía', fatherName: 'Herrera', schoolId: 'S1' },
  messages: [{ body: 'Hola', senderId: 'u-parent', createdAt: new Date('2026-12-01T10:00:00Z') }],
  ...over,
});

function setup(w: World) {
  const calls: Record<string, number> = {};
  const count = (name: string) => (calls[name] = (calls[name] ?? 0) + 1);
  const prisma = {
    user: {
      findMany: jest.fn(async ({ where }) => {
        count('user.findMany');
        return (where.id.in as string[]).filter((id) => w.users[id]).map((id) => ({ id, ...w.users[id] }));
      }),
    },
    teacher: {
      findMany: jest.fn(async ({ where }) => {
        count('teacher.findMany');
        return (where.userId.in as string[]).filter((id) => id in w.teacherPhotos).map((userId) => ({ userId, photoKey: w.teacherPhotos[userId] }));
      }),
      findFirst: jest.fn(async () => ({ id: 'T1', officeHours: null })),
    },
    student: {
      // The resolver (select has photoKey) and the access rules (select has organizationId) share this table.
      findMany: jest.fn(async ({ where, select }) => {
        count('student.findMany');
        const ids = where.id.in as string[];
        return ids
          .filter((id) => id === 'st-1')
          .map((id) =>
            select.photoKey
              ? { id, photoKey: w.studentPhoto, classGroup: { name: '6.° A' }, user: null }
              : {
                  id,
                  organizationId: 'org-1',
                  userId: null,
                  parents: select.parents.where.userId === 'u-parent' ? [{ id: 'p1' }] : [],
                  classGroup: { teacher: { userId: 'u-teacher' } },
                  photoConsent: w.consent ? { status: w.consent } : null,
                },
          );
      }),
      count: jest.fn(async () => 1),
    },
    courseEnrollment: { findMany: jest.fn(async () => []) },
    course: { findMany: jest.fn(async () => []) },
    directConversation: {
      findMany: jest.fn(async () => w.conversations),
      findFirst: jest.fn(async ({ where }) => {
        const me = (where.OR as Array<Record<string, string>>).map((o) => Object.values(o)[0]);
        return w.conversations.find((c) => c['id'] === where.id && (me.includes(c['staffUserId'] as string) || me.includes(c['parentUserId'] as string))) ?? null;
      }),
      update: jest.fn(async () => ({})),
    },
    directMessage: {
      findMany: jest.fn(async () => w.messages),
      count: jest.fn(async () => 0),
    },
    directConversationReport: { count: jest.fn(async () => 0) },
    schoolInboxHandler: { count: jest.fn(async () => 1) },
  };
  const avatars = {
    getPhotoUrl: jest.fn(async (key: string) => `signed:${key}`),
    getAvatarUrl: jest.fn(async (key: string) => `signed:${key}`),
  };
  const storage = { url: jest.fn(async (key: string) => `signed:${key}`) };
  const access = new StudentPhotoAccessService(prisma as never);
  const faces = new DirectAvatarsService(prisma as never, avatars as never, access, storage as never);
  const service = new DirectService(prisma as never, noMentions, undefined, faces);
  return { service, faces, prisma, calls, avatars };
}

describe('direct avatars: the counterpart (BR-COM-006.1)', () => {
  it("shows a teacher's signed official photo to the other participant, else their image, else initials", async () => {
    const w = world({ conversations: [baseConversation()] });
    const { service } = setup(w);
    const [row] = await service.list(parent);
    expect(row.counterpart).toEqual({ id: 'u-teacher', name: 'u-teacher', imageUrl: 'signed:profile-photos/teachers/t-1/1.jpg', color: 'hsl(210, 70%, 70%)' });

    w.teacherPhotos = {};
    expect((await service.list(parent))[0].counterpart.imageUrl).toBe('https://cdn.example/teacher.png');

    w.users['u-teacher'] = { image: null, color: null };
    expect((await service.list(parent))[0].counterpart).toMatchObject({ imageUrl: null, color: null });
  });

  it("shows a parent's image (a stored key is signed) or initials to the staff side", async () => {
    const w = world({ conversations: [baseConversation()] });
    const { service } = setup(w);
    expect((await service.list(teacher))[0].counterpart).toMatchObject({ id: 'u-parent', imageUrl: 'https://cdn.example/parent.png', color: 'hsl(10, 70%, 70%)' });
    w.users['u-parent'].image = 'avatars/u-parent/1.png';
    expect((await service.list(teacher))[0].counterpart.imageUrl).toBe('signed:avatars/u-parent/1.png');
    w.users['u-parent'].image = null;
    expect((await service.list(teacher))[0].counterpart.imageUrl).toBeNull();
  });

  it('carries the sender picture on every message of the thread', async () => {
    const w = world({
      conversations: [baseConversation()],
      messages: [{ id: 'M1', body: 'Hola', senderId: 'u-teacher', createdAt: new Date(), sender: person('u-teacher'), mentions: [] }],
    });
    const { service } = setup(w);
    const detail = await service.get(parent, 'D1');
    expect(detail.messages[0].sender).toMatchObject({ id: 'u-teacher', imageUrl: 'signed:profile-photos/teachers/t-1/1.jpg' });
  });
});

describe("direct avatars: the student's photo follows consent (BR-COM-006.1, BR-PPL-001.8)", () => {
  const studentFor = async (caller: never, w: World) => {
    const { service } = setup(w);
    return (await service.list(caller))[0].student;
  };
  const conv = () => [baseConversation({ staffUserId: 'u-teacher' })];

  it("gives a guardian the photo whatever the consent, from any organization", async () => {
    for (const consent of ['GRANTED', 'PENDING', 'DENIED', null] as const) {
      expect((await studentFor(parent, world({ consent, conversations: conv() })))?.imageUrl).toBe(`signed:${PHOTO}`);
    }
  });

  it("gives the organization's admin the photo whatever the consent, and an admin of another organization none", async () => {
    const adminConv = [baseConversation({ staffUserId: 'u-admin', staffUser: person('u-admin') })];
    expect((await studentFor(admin, world({ consent: 'DENIED', conversations: adminConv })))?.imageUrl).toBe(`signed:${PHOTO}`);
    const foreign = [baseConversation({ staffUserId: 'u-foreign-admin', staffUser: person('u-foreign-admin') })];
    expect((await studentFor(foreignAdmin, world({ consent: 'GRANTED', conversations: foreign })))?.imageUrl).toBeNull();
  });

  it("gives the student's teacher the photo only with consent Autorizado", async () => {
    expect((await studentFor(teacher, world({ consent: 'GRANTED', conversations: conv() })))?.imageUrl).toBe(`signed:${PHOTO}`);
    for (const consent of ['PENDING', 'DENIED', null] as const) {
      expect((await studentFor(teacher, world({ consent, conversations: conv() })))?.imageUrl).toBeNull();
    }
  });

  it('gives a teacher with no relationship to the student none, even with consent', async () => {
    const other = [baseConversation({ staffUserId: 'u-other-teacher', staffUser: person('u-other-teacher') })];
    expect((await studentFor(otherTeacher, world({ consent: 'GRANTED', conversations: other })))?.imageUrl).toBeNull();
  });

  it('sends no photo when the student has none, and a stable colour and the group either way', async () => {
    const s = await studentFor(parent, world({ studentPhoto: null, conversations: conv() }));
    expect(s).toEqual({ id: 'st-1', name: 'Sofía Herrera', group: '6.° A', imageUrl: null, color: colorFromId('st-1') });
    expect(colorFromId('st-1')).toMatch(/^hsl\(\d+, 70%, 70%\)$/);
  });

  it('never puts the raw key in the payload', async () => {
    const { service } = setup(world({ consent: 'GRANTED', conversations: conv() }));
    const text = JSON.stringify(await service.list(teacher));
    expect(text).not.toContain('"profile-photos/');
  });
});

describe('direct avatars: the school inbox stays anonymous for parents (BR-COM-006.2)', () => {
  const inbox = () =>
    baseConversation({
      kind: 'SCHOOL_INBOX',
      staffUserId: null,
      staffUser: null,
      schoolId: 'S1',
      subject: 'Certificado de notas',
      assigneeUserId: 'u-handler',
      school: { id: 'S1', name: 'Colegio San Agustín', logo: 'logos/s1.png', primaryColor: '#123456' },
      category: { name: 'Documentos' },
    });
  const reply = { id: 'M2', body: 'Se lo enviamos mañana.', senderId: 'u-handler', createdAt: new Date(), sender: person('u-handler'), mentions: [] };
  const own = { id: 'M1', body: 'Hola', senderId: 'u-parent', createdAt: new Date(), sender: person('u-parent'), mentions: [] };

  it('lists the school, with its crest, and no handler', async () => {
    const w = world({ conversations: [inbox()] });
    const { service, prisma } = setup(w);
    const [row] = await service.list(parent);
    expect(row.counterpart).toEqual(SCHOOL_STAFF);
    expect(row.school).toEqual({ id: 'S1', name: 'Colegio San Agustín', logoUrl: 'signed:logos/s1.png', primaryColor: '#123456' });
    const text = JSON.stringify(row);
    for (const leak of ['u-handler', 'handler.png', 'hsl(90']) expect(text).not.toContain(leak);
    // Nobody but the parent's own side is even looked up.
    expect(JSON.stringify(prisma.user.findMany.mock.calls)).not.toContain('u-handler');
  });

  it('opens it with the handler as the school: no id, name, image or colour', async () => {
    // Newest first, as the query returns them.
    const w = world({ conversations: [inbox()], messages: [reply, own] });
    const { service, prisma } = setup(w);
    const detail = await service.get(parent, 'D1');
    expect(detail.counterpart).toEqual(SCHOOL_STAFF);
    expect(detail.messages.map((m) => m.sender)).toEqual([expect.objectContaining({ id: 'u-parent', imageUrl: 'https://cdn.example/parent.png' }), SCHOOL_STAFF]);
    const text = JSON.stringify(detail);
    for (const leak of ['u-handler', 'handler.png', 'hsl(90']) expect(text).not.toContain(leak);
    expect(JSON.stringify(prisma.user.findMany.mock.calls)).not.toContain('u-handler');
    expect(detail.school?.logoUrl).toBe('signed:logos/s1.png');
  });
});

describe('direct avatars: one batch per kind (BR-COM-006.3)', () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      baseConversation({
        id: `D${i}`,
        parentUserId: `u-p${i}`,
        parentUser: person(`u-p${i}`),
        studentId: `st-${i}`,
        student: { id: `st-${i}`, firstName: 'A', fatherName: `B${i}`, schoolId: 'S1' },
        school: { id: 'S1', name: 'Colegio', logo: 'logos/s1.png', primaryColor: null },
      }),
    );

  it('runs the same queries for 1 conversation and for 50, one per kind', async () => {
    const one = setup(world({ conversations: many(1) }));
    await one.service.list(teacher);
    const fifty = setup(world({ conversations: many(50) }));
    await fifty.service.list(teacher);
    expect(fifty.calls['user.findMany']).toBe(1);
    expect(fifty.calls['teacher.findMany']).toBe(1);
    expect(fifty.calls['student.findMany']).toBe(one.calls['student.findMany']);
    expect(fifty.prisma.courseEnrollment.findMany.mock.calls.length).toBe(one.prisma.courseEnrollment.findMany.mock.calls.length);
    // Every student id and every user id of the page rides in that one query.
    expect((fifty.prisma.user.findMany.mock.calls[0] as unknown[][])[0]).toMatchObject({ where: { id: { in: expect.arrayContaining(['u-p0', 'u-p49']) } } });
    expect(fifty.prisma.user.findMany.mock.calls[0][0].where.id.in).toHaveLength(50);
  });

  it('asks for nothing when no conversation has a person, student or school', async () => {
    const { service, calls } = setup(world({ conversations: [] }));
    await service.list(teacher);
    expect(calls).toEqual({});
  });
});

describe('direct avatars: tenancy is unchanged', () => {
  it('answers 404 to a teacher of another organization opening the conversation', async () => {
    const { service, prisma } = setup(world({ conversations: [baseConversation()] }));
    await expect(service.get(foreignTeacher, 'D1')).rejects.toMatchObject({ status: 404, message: errorText('communication.conversationNotFound') });
    // And nothing was resolved for them.
    expect(prisma.user.findMany).not.toHaveBeenCalled();
    expect(prisma.student.findMany).not.toHaveBeenCalled();
  });
});

describe("direct avatars: the sheet's teachers and school (COM-006 FR .1, .3, BR .3)", () => {
  const teacherRow = (userId: string) => ({
    user: person(userId),
    courses: [{ name: 'Matemáticas' }],
    classGroups: [],
    officeHours: null,
  });

  /** The parent's lists: the same fake database, with the lookups `teachers()` and `inboxSchools()` add. */
  function sheet(userIds: string[]) {
    const w = world({
      users: Object.fromEntries(userIds.map((id) => [id, { image: id === 'u-t0' ? 'https://cdn.example/t0.png' : null, color: 'hsl(210, 70%, 70%)' }])),
      teacherPhotos: { 'u-t1': 'profile-photos/teachers/t-1/1.jpg' },
    });
    const s = setup(w);
    const photos = s.prisma.teacher.findMany;
    s.prisma.teacher.findMany = jest.fn(async (args: { where: { userId: { in?: string[]; not?: null } } }) =>
      args.where.userId.in ? photos(args as never) : userIds.map(teacherRow),
    ) as never;
    Object.assign(s.prisma.student, {
      findFirst: jest.fn(async () => ({ id: 'st-1', organizationId: 'org-1', classGroupId: null, schoolId: 'S1' })),
    });
    Object.assign(s.prisma, {
      school: {
        findFirst: jest.fn(async () => ({ id: 'S1', name: 'Colegio San Agustín', logo: 'logos/s1.png', primaryColor: '#123456' })),
      },
      schoolInboxCategory: { count: jest.fn(async () => 1), findMany: jest.fn(async () => [{ id: 'K1', name: 'Pagos' }]) },
    });
    return s;
  }

  it("gives each teacher the photo the parent may see, else their image, else initials on their colour", async () => {
    const { service } = sheet(['u-t0', 'u-t1', 'u-t2']);
    const rows = await service.teachers(parent, 'st-1');
    expect(rows.map((r) => [r.userId, r.imageUrl, r.color])).toEqual([
      ['u-t0', 'https://cdn.example/t0.png', 'hsl(210, 70%, 70%)'],
      ['u-t1', 'signed:profile-photos/teachers/t-1/1.jpg', 'hsl(210, 70%, 70%)'],
      ['u-t2', null, 'hsl(210, 70%, 70%)'],
    ]);
  });

  it('resolves 1 teacher and 40 teachers with the same lookups, and sends no handler data', async () => {
    const one = sheet(['u-t0']);
    await one.service.teachers(parent, 'st-1');
    const ids = Array.from({ length: 40 }, (_, i) => `u-t${i}`);
    const many = sheet(ids);
    const rows = await many.service.teachers(parent, 'st-1');
    expect(rows).toHaveLength(40);
    expect(many.calls['user.findMany']).toBe(1);
    expect(many.calls['teacher.findMany']).toBe(one.calls['teacher.findMany']);
    expect(many.prisma.user.findMany.mock.calls[0][0].where.id.in).toHaveLength(40);
    expect(JSON.stringify(rows)).not.toContain('"profile-photos/');
  });

  it("gives the school's inbox its crest, signed, in one call, and no raw key", async () => {
    const { service, calls } = sheet(['u-t0']);
    const schools = await service.inboxSchools(parent, 'st-1');
    expect(schools).toEqual([
      { id: 'S1', name: 'Colegio San Agustín', logoUrl: 'signed:logos/s1.png', primaryColor: '#123456', categories: [{ id: 'K1', name: 'Pagos' }] },
    ]);
    expect(calls['user.findMany']).toBeUndefined();
  });
});

describe('direct avatars: the staff recipients (COM-006 FR .10, BR .1, .3)', () => {
  const guardian = (id: string) => ({ user: person(id) });
  const row = (n: number) => ({
    id: n === 0 ? 'st-1' : `st-${n}`,
    firstName: 'Sofía',
    fatherName: `H${n}`,
    classGroup: { name: '6.° A' },
    parents: [guardian(`u-g${n}a`), guardian(`u-g${n}b`)],
  });

  /** The staff lookups of `recipients()` over the avatars fake: the caller's staff record and the matching students. */
  function recipients(rows: ReturnType<typeof row>[], w: World = world()) {
    const s = setup(w);
    const photos = s.prisma.student.findMany;
    Object.assign(s.prisma.student, {
      findMany: jest.fn(async (args: { where: { id?: unknown }; select: Record<string, unknown> }) => (args.where.id ? photos(args as never) : rows)),
    });
    Object.assign(s.prisma.teacher, { findFirst: jest.fn(async () => ({ id: 'T1' })) });
    for (const r of rows) w.users[`u-g${r.id.slice(3) || 0}a`] = { image: null, color: 'hsl(30, 70%, 70%)' };
    return s;
  }

  it('gives the student a photo only to a teacher with consent, and an admin always; the colour either way', async () => {
    const rows = [row(0)];
    const withConsent = recipients(rows, world({ consent: 'GRANTED' }));
    expect((await withConsent.service.recipients(teacher))[0].student).toEqual({
      id: 'st-1', name: 'Sofía H0', group: '6.° A', imageUrl: `signed:${PHOTO}`, color: colorFromId('st-1'),
    });
    const noConsent = recipients(rows, world({ consent: 'PENDING' }));
    const s = (await noConsent.service.recipients(teacher))[0].student;
    expect(s.imageUrl).toBeNull();
    expect(s.color).toBe(colorFromId('st-1'));
    const asAdmin = recipients(rows, world({ consent: 'DENIED' }));
    expect((await asAdmin.service.recipients(admin))[0].student.imageUrl).toBe(`signed:${PHOTO}`);
  });

  it('gives each guardian their image and colour, and never a raw key', async () => {
    const w = world({ users: { 'u-g0a': { image: 'https://cdn.example/g.png', color: 'hsl(30, 70%, 70%)' } } });
    const { service } = recipients([row(0)], w);
    const [r] = await service.recipients(admin);
    expect(r.parents).toEqual([
      { id: 'u-g0a', name: 'u-g0a', imageUrl: 'https://cdn.example/g.png', color: 'hsl(30, 70%, 70%)' },
      { id: 'u-g0b', name: 'u-g0b', imageUrl: null, color: null },
    ]);
    expect(JSON.stringify(r)).not.toContain('"profile-photos/');
  });

  it('resolves 1 and 30 students with the same lookups, the users in one query', async () => {
    const one = recipients([row(0)]);
    await one.service.recipients(teacher);
    const many = recipients(Array.from({ length: 30 }, (_, i) => row(i)));
    const out = await many.service.recipients(teacher);
    expect(out).toHaveLength(30);
    expect(many.calls['user.findMany']).toBe(1);
    expect(many.prisma.user.findMany.mock.calls[0][0].where.id.in).toHaveLength(60);
    expect(many.calls['teacher.findMany'] ?? 0).toBe(one.calls['teacher.findMany'] ?? 0);
  });
});
