import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { noMentions } from './test-mentions';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { CHANNEL_NOT_FOUND, ChannelsService, MEMBERS_DENIED } from './channels.service';

/** COM-005-S10: the members page (FR .22, BR .4). Org-1, group G1: 3 students with an account, 1 without; 2 parents with an account. */
const user = (userId: string, role: string, organizationId = 'org-1') => ({ userId, role, organizationId }) as never;
const teacher = user('u-teacher', 'TEACHER');
const parent = user('u-p1', 'PARENT');

const channel = (over: Record<string, unknown> = {}) => ({
  id: 'CH1',
  organizationId: 'org-1',
  scope: 'CLASS_GROUP',
  schoolId: 'S1',
  studyPlanId: null,
  classGroupId: 'G1',
  courseId: null,
  assignmentId: null,
  name: '6.° A',
  audienceStudents: true,
  audienceParents: true,
  organization: { name: 'Org' },
  school: null,
  studyPlan: null,
  classGroup: { name: '6.° A' },
  course: null,
  assignment: null,
  ...over,
});

const person = (name: string) => ({ name, firstName: name, lastName: '' });
const students = [
  { id: 's1', userId: 'u-s1', firstName: 'Zoe', fatherName: 'Castillo', user: person('Zoe Castillo'), classGroup: { name: '6.° A' } },
  { id: 's2', userId: 'u-s2', firstName: 'Ana', fatherName: 'Pérez', user: person('Ana Pérez'), classGroup: { name: '6.° A' } },
  { id: 's3', userId: 'u-s3', firstName: 'Álvaro', fatherName: 'Díaz', user: person('Álvaro Díaz'), classGroup: { name: '6.° A' } },
  { id: 's4', userId: null, firstName: 'Sin', fatherName: 'Cuenta', user: null, classGroup: { name: '6.° A' } },
];
// Beto is outside the audience: the `where` on the relation keeps only the children in it.
const parents = [
  { userId: 'u-p1', user: person('Luis Castillo'), students: [students[1], students[0]] },
  { userId: 'u-p2', user: person('Marta Díaz'), students: [students[2]] },
];

function setup(opts: { channel?: ReturnType<typeof channel>; manages?: boolean } = {}) {
  const ch = opts.channel ?? channel();
  const prisma = {
    teacher: { findFirst: jest.fn(async () => ({ id: 'T1' })) },
    channel: { findUnique: jest.fn(async () => ch), count: jest.fn(async () => (opts.manages === false ? 0 : 1)) },
    student: {
      count: jest.fn(async () => students.filter((s) => s.userId).length),
      findMany: jest.fn(async ({ where }) => {
        // Placement lookups for the member context: u-p1 follows Zoe; nobody else is placed.
        const placed = { ...students[0], organizationId: 'org-1', schoolId: 'S1', classGroupId: 'G1', classGroup: { studyPlanId: 'P1' }, courseEnrollments: [] };
        if (where.parents?.some?.userId === 'u-p1') return [placed];
        if (where.parents || typeof where.userId === 'string') return [];
        return students.filter((s) => s.userId);
      }),
    },
    channelPost: { findMany: jest.fn(async () => []) },
    channelReply: { findMany: jest.fn(async () => []), groupBy: jest.fn(async () => []) },
    user: { findMany: jest.fn(async () => []) },
    parent: { count: jest.fn(async () => parents.length), findMany: jest.fn(async () => parents) },
  };
  return { service: new ChannelsService(prisma as never, noMentions), prisma };
}

describe('ChannelsService.members (COM-005-S10)', () => {
  it('lists both sides, sorted by name, matching the reach counts @FR-COM-005.22 @BR-COM-005.4', async () => {
    const { service } = setup();
    const members = await service.members(teacher, 'CH1');
    const detail = await service.get(teacher, 'CH1');
    expect(members.channelName).toBe('6.° A');
    expect(members.students?.map((s) => s.name)).toEqual(['Álvaro Díaz', 'Ana Pérez', 'Zoe Castillo']);
    expect(members.students?.[0]).toEqual({ userId: 'u-s3', kind: 'STUDENT', name: 'Álvaro Díaz', group: '6.° A', children: [] });
    expect(members.students?.length).toBe(detail.reach?.students);
    expect(members.parents?.length).toBe(detail.reach?.parents);
  });

  it('uses the reach rule: accounts only, parents of students in the audience @BR-COM-005.4', async () => {
    const { service, prisma } = setup();
    await service.members(teacher, 'CH1');
    expect(prisma.student.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ classGroupId: 'G1', userId: { not: null } }) }),
    );
    expect(prisma.parent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: 'org-1',
          userId: { not: null },
          students: { some: expect.objectContaining({ classGroupId: 'G1' }) },
        }),
      }),
    );
    // Parents' children are filtered by the same audience rule, never selecting contact data.
    const args = (prisma.parent.findMany.mock.calls as unknown as [unknown][])[0][0] as { select: { students: { where: unknown }; user: unknown } };
    expect(args.select.students.where).toEqual(expect.objectContaining({ classGroupId: 'G1' }));
    expect(JSON.stringify(args.select)).not.toMatch(/email|phone/i);
  });

  it("lists each parent's children in the audience @FR-COM-005.22", async () => {
    const { service } = setup();
    const { parents: list } = await service.members(teacher, 'CH1');
    expect(list?.map((p) => [p.name, p.children.map((c) => c.name)])).toEqual([
      ['Luis Castillo', ['Ana Pérez', 'Zoe Castillo']],
      ['Marta Díaz', ['Álvaro Díaz']],
    ]);
  });

  it('leaves out a side the channel does not address @BR-COM-005.4', async () => {
    const a = setup({ channel: channel({ audienceParents: false }) });
    const onlyStudents = await a.service.members(teacher, 'CH1');
    expect(onlyStudents.parents).toBeNull();
    expect(onlyStudents.students).toHaveLength(3);
    expect(a.prisma.parent.findMany).not.toHaveBeenCalled();
    const b = setup({ channel: channel({ audienceStudents: false }) });
    const onlyParents = await b.service.members(teacher, 'CH1');
    expect(onlyParents.students).toBeNull();
    expect(b.prisma.student.findMany).not.toHaveBeenCalled();
  });

  it('refuses a member @FR-COM-005.22', async () => {
    const { service } = setup({ manages: false });
    await expect(service.members(parent, 'CH1')).rejects.toThrow(new ForbiddenException(MEMBERS_DENIED));
  });

  it('answers 404 to another organization @FR-COM-005.22', async () => {
    const { service } = setup({ manages: false });
    await expect(service.members(user('u-admin2', 'ORG_ADMIN', 'org-2'), 'CH1')).rejects.toThrow(
      new NotFoundException(CHANNEL_NOT_FOUND),
    );
  });
});
