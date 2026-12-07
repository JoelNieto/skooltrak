// See assignment-access.spec.ts: keep `@/auth` and Prisma out of this Jest setup.
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { AssignmentAccessService } from './assignment-access.service';
import { AssignmentMentionsService, canViewAssignments, extractKeys } from './assignment-mentions';

describe('extractKeys (ACA-003 BR .8)', () => {
  it('finds keys with or without #, in any case, upper-cased', () => {
    expect(extractKeys('Duda sobre mat7-12, gracias')).toEqual(['MAT7-12']);
    expect(extractKeys('Se extiende #MAT7-12 y MAT7-13 hasta el viernes')).toEqual(['MAT7-12', 'MAT7-13']);
  });

  it('accepts punctuation, line breaks and the ends of the text around a key', () => {
    expect(extractKeys('(MAT7-12).')).toEqual(['MAT7-12']);
    expect(extractKeys('MAT7-12')).toEqual(['MAT7-12']);
    expect(extractKeys('hola\nMAT7-12\n¿ok?')).toEqual(['MAT7-12']);
    expect(extractKeys('"MAT7-12"; MAT7-13!')).toEqual(['MAT7-12', 'MAT7-13']);
  });

  it('is not fooled by letters or digits glued to the key, accented ones included', () => {
    expect(extractKeys('XMAT7-12')).not.toContain('MAT7-12');
    expect(extractKeys('MAT7-12a')).toEqual([]);
    expect(extractKeys('MAT7-12á')).toEqual([]);
    expect(extractKeys('éMAT7-12')).toEqual([]);
    expect(extractKeys('MAT7-123')).toEqual(['MAT7-123']);
  });

  it('skips anything inside a URL, but not a key next to it', () => {
    expect(extractKeys('https://x.test/MAT7-12')).toEqual([]);
    expect(extractKeys('mira http://x.test/a?k=MAT7-12&b=1 y www.x.test/MAT7-13')).toEqual([]);
    expect(extractKeys('mira https://x.test/MAT7-12 y MAT7-13')).toEqual(['MAT7-13']);
  });

  it('keeps each key once, in order of appearance', () => {
    expect(extractKeys('MAT7-12 mat7-12 #MAT7-12 LEN7-3 MAT7-12')).toEqual(['MAT7-12', 'LEN7-3']);
  });

  it('keeps at most 20 keys', () => {
    const body = Array.from({ length: 25 }, (_, i) => `MAT7-${i + 1}`).join(' ');
    const keys = extractKeys(body);
    expect(keys).toHaveLength(20);
    expect(keys[19]).toBe('MAT7-20');
  });
});

// ── Fixture ────────────────────────────────────────────────────────────────────────────────────
// Org 1 has two schools. SCH1: course C1 (teacher-1), groups G1 and G2. S1 (G1, parent u-parent) and
// S3 (G2) are enrolled in C1; S4 is in no course. SCH2: course C2, student S2 (G3). Org 2: SCH9, C9.
const courses = [
  { id: 'C1', name: 'Matemáticas 7°', organizationId: 'org-1', schoolId: 'SCH1', teacherId: 'teacher-1' },
  { id: 'C2', name: 'Matemáticas B', organizationId: 'org-1', schoolId: 'SCH2', teacherId: 'teacher-1' },
  { id: 'C9', name: 'Math 9', organizationId: 'org-2', schoolId: 'SCH9', teacherId: 'teacher-9' },
];
const schools = [
  { id: 'SCH1', organizationId: 'org-1' },
  { id: 'SCH2', organizationId: 'org-1' },
  { id: 'SCH9', organizationId: 'org-2' },
];
const students = [
  { userId: 'u-s1', organizationId: 'org-1', classGroupId: 'G1', courseIds: ['C1'], parentUserIds: ['u-parent'] },
  { userId: 'u-s3', organizationId: 'org-1', classGroupId: 'G2', courseIds: ['C1'], parentUserIds: [] },
  { userId: 'u-s4', organizationId: 'org-1', classGroupId: 'G2', courseIds: [], parentUserIds: [] },
  { userId: 'u-s2', organizationId: 'org-1', classGroupId: 'G3', courseIds: ['C2'], parentUserIds: [] },
  { userId: 'u-s9', organizationId: 'org-2', classGroupId: 'G9', courseIds: ['C9'], parentUserIds: [] },
];
// MAT7-12 exists in SCH1, SCH2 and (another organization) SCH9. MAT7-13 and LEN7-1 only in SCH1.
const baseAssignments = [
  { id: 'A1', courseId: 'C1', schoolId: 'SCH1', key: 'MAT7-12', title: 'Guía 4: fracciones', dates: ['G1'] },
  { id: 'A3', courseId: 'C1', schoolId: 'SCH1', key: 'MAT7-13', title: 'Taller 5', dates: ['G1', 'G2'] },
  { id: 'A4', courseId: 'C1', schoolId: 'SCH1', key: 'LEN7-1', title: 'Lectura', dates: ['G1'] },
  { id: 'A2', courseId: 'C2', schoolId: 'SCH2', key: 'MAT7-12', title: 'Guía B', dates: ['G3'] },
  { id: 'A9', courseId: 'C9', schoolId: 'SCH9', key: 'MAT7-12', title: 'Secreta', dates: ['G9'] },
];

function fakePrisma(assignments = baseAssignments) {
  const calls = { assignmentFindMany: 0, forIds: 0, courseFindUnique: 0 };
  const prisma = {
    calls,
    course: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        calls.courseFindUnique++;
        return courses.find((c) => c.id === where.id) ?? null;
      },
    },
    school: {
      findUnique: async ({ where }: { where: { id: string } }) => schools.find((s) => s.id === where.id) ?? null,
    },
    assignment: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      findMany: async ({ where }: { where: any }) => {
        calls.assignmentFindMany++;
        if (where.id) {
          calls.forIds++;
          return assignments
            .filter((a) => where.id.in.includes(a.id))
            .map((a) => ({
              id: a.id,
              title: a.title,
              courseId: a.courseId,
              course: { name: courses.find((c) => c.id === a.courseId)!.name },
              dates: a.dates.map((classGroupId) => ({ classGroupId })),
            }));
        }
        return assignments
          .filter(
            (a) =>
              a.key === where.key &&
              where.school.organizationId.in.includes(schools.find((s) => s.id === a.schoolId)!.organizationId),
          )
          .map((a) => ({ id: a.id, courseId: a.courseId, schoolId: a.schoolId }));
      },
    },
    student: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      findMany: async ({ where }: { where: any }) =>
        students
          .filter((s) => {
            if (where.userId && s.userId !== where.userId) return false;
            if (where.organizationId && s.organizationId !== where.organizationId) return false;
            if (where.parents?.some?.userId && !s.parentUserIds.includes(where.parents.some.userId)) return false;
            const courseId = where.courseEnrollments?.some?.courseId;
            return !courseId || s.courseIds.includes(courseId);
          })
          .map((s) => ({ classGroupId: s.classGroupId, organizationId: s.organizationId })),
    },
  };
  return prisma;
}

const VIEW = ['VIEW_ASSIGNMENTS'];
const user = (userId: string, role: string, organizationId: string | null = 'org-1', permissions = VIEW) =>
  ({ userId, role, organizationId, permissions }) as never;
const teacher = user('u-teacher', 'TEACHER');
const admin = user('u-admin', 'ORG_ADMIN', 'org-1', []);
const s1 = user('u-s1', 'STUDENT');
const s3 = user('u-s3', 'STUDENT');
const s2 = user('u-s2', 'STUDENT');
const outsider = user('u-s4', 'STUDENT');
const parent = user('u-parent', 'PARENT', null);
const officeStaff = user('u-staff', 'STAFF', 'org-1', ['COMMUNICATION_INBOX']);
const otherOrgTeacher = user('u-teacher9', 'TEACHER', 'org-2');

function build(assignments = baseAssignments) {
  const prisma = fakePrisma(assignments);
  const service = new AssignmentMentionsService(prisma as never, new AssignmentAccessService(prisma as never));
  return { service, prisma };
}

describe('canViewAssignments', () => {
  it('follows PermissionsGuard: admins always, others need VIEW_ASSIGNMENTS', () => {
    expect(canViewAssignments(admin)).toBe(true);
    expect(canViewAssignments(teacher)).toBe(true);
    expect(canViewAssignments(officeStaff)).toBe(false);
    expect(canViewAssignments(undefined)).toBe(false);
  });
});

describe('AssignmentMentionsService.resolveForAuthor (BR .6, .9)', () => {
  it('resolves what the author may see, upper-cased, once per key', async () => {
    const { service } = build();
    expect(await service.resolveForAuthor(teacher, 'Ver #mat7-13 y MAT7-13 y LEN7-1', 'SCH1')).toEqual([
      { key: 'MAT7-13', assignmentId: 'A3' },
      { key: 'LEN7-1', assignmentId: 'A4' },
    ]);
  });

  it('stores nothing for a key that does not exist, or is not a key', async () => {
    const { service } = build();
    expect(await service.resolveForAuthor(teacher, 'MAT7-99 XMAT7-13 MAT7-13a https://x.test/MAT7-13', 'SCH1')).toEqual(
      [],
    );
  });

  it('never throws and stores nothing when the author may not see the assignment', async () => {
    const { service } = build();
    // Enrolled in no group of Matemáticas 7° (BR .6, the S2 scenario).
    expect(await service.resolveForAuthor(outsider, '¿Alguien hizo MAT7-13?', 'SCH1')).toEqual([]);
    expect(await service.resolveForAuthor(outsider, '¿Alguien hizo MAT7-13?')).toEqual([]);
  });

  it('a student of the course may mention it', async () => {
    const { service } = build();
    expect(await service.resolveForAuthor(s1, 'MAT7-13', 'SCH1')).toEqual([{ key: 'MAT7-13', assignmentId: 'A3' }]);
  });

  it("never resolves another organization's key (cross-tenant)", async () => {
    const { service } = build();
    expect(await service.resolveForAuthor(teacher, 'MAT7-12', 'SCH9')).toEqual([]);
    expect(await service.resolveForAuthor(otherOrgTeacher, 'MAT7-13 LEN7-1', 'SCH1')).toEqual([]);
    // Without context the other organization's MAT7-12 (A9) is never a candidate for org 1's author.
    const { service: single } = build(baseAssignments.filter((a) => a.id !== 'A2'));
    expect(await single.resolveForAuthor(teacher, 'MAT7-12')).toEqual([{ key: 'MAT7-12', assignmentId: 'A1' }]);
  });

  it('a key in two schools of the organization needs the school context', async () => {
    const { service } = build();
    expect(await service.resolveForAuthor(teacher, 'MAT7-12')).toEqual([]);
    expect(await service.resolveForAuthor(teacher, 'MAT7-12', 'SCH1')).toEqual([
      { key: 'MAT7-12', assignmentId: 'A1' },
    ]);
    expect(await service.resolveForAuthor(teacher, 'MAT7-12', 'SCH2')).toEqual([
      { key: 'MAT7-12', assignmentId: 'A2' },
    ]);
    // A school without the key falls back to the author's only match.
    expect(await service.resolveForAuthor(teacher, 'MAT7-13', 'SCH2')).toEqual([
      { key: 'MAT7-13', assignmentId: 'A3' },
    ]);
  });

  it("a parent's context is the child's school; their organizations are their children's", async () => {
    const { service } = build();
    expect(await service.resolveForAuthor(parent, 'Duda sobre mat7-12', 'SCH1')).toEqual([
      { key: 'MAT7-12', assignmentId: 'A1' },
    ]);
    expect(await service.resolveForAuthor(parent, 'MAT7-13')).toEqual([{ key: 'MAT7-13', assignmentId: 'A3' }]);
  });

  it('staff without VIEW_ASSIGNMENTS mention nothing', async () => {
    const { service, prisma } = build();
    expect(await service.resolveForAuthor(officeStaff, 'MAT7-13', 'SCH1')).toEqual([]);
    expect(prisma.calls.assignmentFindMany).toBe(0);
  });

  it('does no lookup for a body without keys', async () => {
    const { service, prisma } = build();
    expect(await service.resolveForAuthor(teacher, 'Sin claves por aquí')).toEqual([]);
    expect(prisma.calls.assignmentFindMany).toBe(0);
  });
});

describe('AssignmentMentionsService.forReader (BR .10)', () => {
  const page = [
    {
      id: 'm1',
      mentions: [
        { key: 'MAT7-13', assignmentId: 'A3' },
        { key: 'LEN7-1', assignmentId: 'A4' },
      ],
    },
    { id: 'm2', mentions: [{ key: 'MAT7-13', assignmentId: 'A3' }] },
    { id: 'm3', mentions: [] },
  ];
  const full = { key: 'MAT7-13', assignmentId: 'A3', title: 'Taller 5', courseName: 'Matemáticas 7°' };

  it('gives the teacher, an admin and an in-course student the details', async () => {
    for (const reader of [teacher, admin, s1, parent]) {
      const { service } = build();
      const result = await service.forReader(reader, page);
      expect(result.get('m2')).toEqual([full]);
      expect(result.get('m3')).toEqual([]);
    }
  });

  it('a student sees the assignments that have a date for their groups, and only those', async () => {
    const { service } = build();
    // S3 is in G2: Taller 5 has a date for G2, Lectura only for G1.
    const result = await service.forReader(s3, page);
    expect(result.get('m1')).toEqual([full, { key: 'LEN7-1' }]);
  });

  it('a reader outside the course gets the key only, with nothing else', async () => {
    for (const reader of [outsider, s2, otherOrgTeacher]) {
      const { service } = build();
      const result = await service.forReader(reader, page);
      expect(result.get('m1')).toEqual([{ key: 'MAT7-13' }, { key: 'LEN7-1' }]);
      expect(JSON.stringify([...result.values()])).not.toMatch(/Taller|Matemáticas|A3|assignmentId/);
    }
  });

  it('staff without VIEW_ASSIGNMENTS get keys only, without querying', async () => {
    const { service, prisma } = build();
    const result = await service.forReader(officeStaff, page);
    expect(result.get('m1')).toEqual([{ key: 'MAT7-13' }, { key: 'LEN7-1' }]);
    expect(prisma.calls.assignmentFindMany).toBe(0);
  });

  it('a deleted assignment (assignmentId cleared) is the key only', async () => {
    const { service } = build();
    const result = await service.forReader(teacher, [{ id: 'm1', mentions: [{ key: 'MAT7-13', assignmentId: null }] }]);
    expect(result.get('m1')).toEqual([{ key: 'MAT7-13' }]);
  });

  it('shows the current title after a rename', async () => {
    const renamed = baseAssignments.map((a) => (a.id === 'A3' ? { ...a, title: 'Taller 5 y 6' } : a));
    const { service } = build(renamed);
    const result = await service.forReader(teacher, [{ id: 'm1', mentions: [{ key: 'MAT7-13', assignmentId: 'A3' }] }]);
    expect(result.get('m1')).toEqual([{ ...full, title: 'Taller 5 y 6' }]);
  });

  it('batches: one assignment query and one visibility check per course for the whole page', async () => {
    const { service, prisma } = build();
    const many = Array.from({ length: 10 }, (_, i) => ({
      id: `m${i}`,
      mentions: [
        { key: 'MAT7-13', assignmentId: 'A3' },
        { key: 'LEN7-1', assignmentId: 'A4' },
        { key: 'MAT7-12', assignmentId: 'A2' },
      ],
    }));
    const result = await service.forReader(s1, many);
    expect(prisma.calls.forIds).toBe(1);
    expect(prisma.calls.assignmentFindMany).toBe(1);
    // C1 and C2: one course lookup each, not one per mention.
    expect(prisma.calls.courseFindUnique).toBe(2);
    expect(result.get('m0')).toEqual([
      full,
      expect.objectContaining({ key: 'LEN7-1', title: 'Lectura' }),
      { key: 'MAT7-12' },
    ]);
  });

  it('does nothing when no message carries a mention', async () => {
    const { service, prisma } = build();
    const result = await service.forReader(teacher, [{ id: 'm3', mentions: [] }, { id: 'm4' }]);
    expect(result.get('m3')).toEqual([]);
    expect(result.get('m4')).toEqual([]);
    expect(prisma.calls.assignmentFindMany).toBe(0);
  });
});
