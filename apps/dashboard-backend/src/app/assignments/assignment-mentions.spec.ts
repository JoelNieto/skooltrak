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
  { id: 'S1', firstName: 'Ana', userId: 'u-s1', organizationId: 'org-1', classGroupId: 'G1', courseIds: ['C1'], parentUserIds: ['u-parent'] },
  { id: 'S3', firstName: 'Beto', userId: 'u-s3', organizationId: 'org-1', classGroupId: 'G2', courseIds: ['C1'], parentUserIds: [] },
  { id: 'S4', firstName: 'Carla', userId: 'u-s4', organizationId: 'org-1', classGroupId: 'G2', courseIds: [], parentUserIds: [] },
  { id: 'S2', firstName: 'Diego', userId: 'u-s2', organizationId: 'org-1', classGroupId: 'G3', courseIds: ['C2'], parentUserIds: [] },
  { id: 'S9', firstName: 'Eva', userId: 'u-s9', organizationId: 'org-2', classGroupId: 'G9', courseIds: ['C9'], parentUserIds: [] },
  // ACA-003-S04: a parent with two children, Zoe (G1) and Luis (G2), both enrolled in C1. The names are
  // in the opposite order of the ids, so "first by first name" is not "first by id".
  { id: 'S5', firstName: 'Zoe', userId: 'u-s5', organizationId: 'org-1', classGroupId: 'G1', courseIds: ['C1'], parentUserIds: ['u-two'] },
  { id: 'S6', firstName: 'Luis', userId: 'u-s6', organizationId: 'org-1', classGroupId: 'G2', courseIds: ['C1'], parentUserIds: ['u-two'] },
  // Another family's child, in G1 and C1, whose parent has a child in no course: sees nothing.
  { id: 'S7', firstName: 'Mara', userId: 'u-s7', organizationId: 'org-1', classGroupId: 'G2', courseIds: [], parentUserIds: ['u-none'] },
];
// MAT7-12 exists in SCH1, SCH2 and (another organization) SCH9. MAT7-13 and LEN7-1 only in SCH1.
type TestAssignment = {
  id: string;
  courseId: string;
  schoolId: string;
  key: string;
  title: string;
  date: string;
  dates: string[];
  dateOf?: Record<string, string>;
};
const baseAssignments: TestAssignment[] = [
  { id: 'A1', courseId: 'C1', schoolId: 'SCH1', key: 'MAT7-12', title: 'Guía 4: fracciones', date: '2026-03-10', dates: ['G1'] },
  { id: 'A3', courseId: 'C1', schoolId: 'SCH1', key: 'MAT7-13', title: 'Taller 5', date: '2026-03-05', dates: ['G1', 'G2'], dateOf: { G2: '2026-03-25' } },
  { id: 'A4', courseId: 'C1', schoolId: 'SCH1', key: 'LEN7-1', title: 'Lectura', date: '2026-03-20', dates: ['G1'] },
  { id: 'A2', courseId: 'C2', schoolId: 'SCH2', key: 'MAT7-12', title: 'Guía B', date: '2026-03-30', dates: ['G3'] },
  { id: 'A9', courseId: 'C9', schoolId: 'SCH9', key: 'MAT7-12', title: 'Secreta', date: '2026-04-01', dates: ['G9'] },
];

/** Evaluates the subset of Prisma `where` the readers use, so the real visibility rule runs against the fake. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function matches(a: TestAssignment, where: any): boolean {
  const course = courses.find((c) => c.id === a.courseId)!;
  return Object.entries(where).every(([k, v]) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = v as any;
    switch (k) {
      case 'AND':
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return (w as any[]).every((x) => matches(a, x));
      case 'OR':
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return (w as any[]).some((x) => matches(a, x));
      case 'id':
        return w.in.includes(a.id);
      case 'courseId':
        return w.in.includes(a.courseId);
      case 'key':
        return a.key.toLowerCase().startsWith(String(w.startsWith).toLowerCase());
      case 'title':
        return a.title.toLowerCase().includes(String(w.contains).toLowerCase());
      case 'course': {
        if (w.organizationId && w.organizationId !== course.organizationId) return false;
        const studentId = w.enrollments?.some?.student?.id;
        return !studentId || students.find((s) => s.id === studentId)!.courseIds.includes(a.courseId);
      }
      case 'dates':
        return a.dates.includes(w.some.classGroupId);
      default:
        throw new Error(`fake prisma: unsupported where key ${k}`);
    }
  });
}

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
      findMany: async ({ where, take, select }: { where: any; take?: number; select?: any }) => {
        calls.assignmentFindMany++;
        if (where.key) {
          return assignments
            .filter(
              (a) =>
                a.key === where.key &&
                where.school.organizationId.in.includes(schools.find((s) => s.id === a.schoolId)!.organizationId),
            )
            .map((a) => ({ id: a.id, courseId: a.courseId, schoolId: a.schoolId }));
        }
        if (where.AND?.[0]?.id) calls.forIds++;
        const found = assignments
          .filter((a) => matches(a, where))
          .sort((x, y) => y.date.localeCompare(x.date) || x.id.localeCompare(y.id))
          .slice(0, take);
        return found.map((a) => ({
          id: a.id,
          key: a.key,
          title: a.title,
          date: new Date(a.date),
          schoolId: a.schoolId,
          courseId: a.courseId,
          course: {
            name: courses.find((c) => c.id === a.courseId)!.name,
            organizationId: courses.find((c) => c.id === a.courseId)!.organizationId,
            // Only when asked for (`select.course.select.enrollments`), like Prisma.
            ...(select?.course?.select?.enrollments
              ? {
                  enrollments: students
                    .filter((s) => s.courseIds.includes(a.courseId))
                    .filter((s) => select.course.select.enrollments.where.studentId.in.includes(s.id))
                    .map((s) => ({ studentId: s.id })),
                }
              : {}),
          },
          dates: a.dates
            .filter((g) => !select?.dates?.where || select.dates.where.classGroupId.in.includes(g))
            .map((classGroupId) => ({
              classGroupId,
              date: new Date(a.dateOf?.[classGroupId] ?? a.date),
            })),
        }));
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
          .map((s) => ({ id: s.id, firstName: s.firstName, classGroupId: s.classGroupId, organizationId: s.organizationId })),
      // The context child of `#` suggestions: `{ AND: [{ id }, who] }`.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      findFirst: async ({ where }: { where: any }) => {
        const [{ id }, who] = where.AND;
        const found = students.find((s) => {
          if (s.id !== id) return false;
          if (who.userId && s.userId !== who.userId) return false;
          if (who.organizationId && s.organizationId !== who.organizationId) return false;
          return !who.parents?.some?.userId || s.parentUserIds.includes(who.parents.some.userId);
        });
        return found ? { courseEnrollments: found.courseIds.map((courseId) => ({ courseId })) } : null;
      },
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
const twoChildren = user('u-two', 'PARENT', null);
const childlessInCourse = user('u-none', 'PARENT', null);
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
  const full = { key: 'MAT7-13', assignmentId: 'A3', title: 'Taller 5', courseName: 'Matemáticas 7°', courseId: 'C1' };

  it('gives the teacher, an admin and an in-course student the details, with the course and no child @FR-ACA-003.7', async () => {
    for (const reader of [teacher, admin, s1]) {
      const { service } = build();
      const result = await service.forReader(reader, page);
      expect(result.get('m2')).toEqual([full]);
      expect(result.get('m3')).toEqual([]);
    }
  });

  it('a parent gets the details, the course and their child @FR-ACA-003.7', async () => {
    const { service } = build();
    const result = await service.forReader(parent, page);
    expect(result.get('m2')).toEqual([{ ...full, studentId: 'S1' }]);
    expect(result.get('m3')).toEqual([]);
  });

  it('a student sees the assignments that have a date for their groups, and only those', async () => {
    const { service } = build();
    // S3 is in G2: Taller 5 has a date for G2, Lectura only for G1.
    const result = await service.forReader(s3, page);
    expect(result.get('m1')).toEqual([full, { key: 'LEN7-1' }]);
    expect(JSON.stringify([...result.values()])).not.toContain('studentId');
  });

  it('a reader outside the course gets the key only, with nothing else', async () => {
    for (const reader of [outsider, s2, otherOrgTeacher]) {
      const { service } = build();
      const result = await service.forReader(reader, page);
      expect(result.get('m1')).toEqual([{ key: 'MAT7-13' }, { key: 'LEN7-1' }]);
      expect(JSON.stringify([...result.values()])).not.toMatch(/Taller|Matemáticas|A3|assignmentId|courseId|studentId/);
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

  it('batches: one assignment query for the whole page, with the rule inside it', async () => {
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
    expect(prisma.calls.courseFindUnique).toBe(0);
    expect(result.get('m0')).toEqual([
      full,
      expect.objectContaining({ key: 'LEN7-1', title: 'Lectura' }),
      { key: 'MAT7-12' },
    ]);
  });

  describe("a parent's child (ACA-003-S04)", () => {
    const mention = (id: string, key: string) => ({ id: `m-${id}`, mentions: [{ key, assignmentId: id }] });
    const studentOf = async (reader: never, id: string, key: string, studentId?: string | null) => {
      const { service } = build();
      const result = await service.forReader(reader, [mention(id, key)], { studentId });
      return result.get(`m-${id}`)?.[0];
    };

    it('with two children who both see it, the first by first name; not by id @FR-ACA-003.7', async () => {
      // Luis (S6) comes before Zoe (S5) by name, though S5 comes first by id.
      expect(await studentOf(twoChildren, 'A3', 'MAT7-13')).toEqual({ ...full, studentId: 'S6' });
      expect(await studentOf(twoChildren, 'A3', 'MAT7-13', null)).toEqual({ ...full, studentId: 'S6' });
    });

    it("the conversation's child wins when they see it @FR-ACA-003.7", async () => {
      expect(await studentOf(twoChildren, 'A3', 'MAT7-13', 'S5')).toEqual({ ...full, studentId: 'S5' });
      expect(await studentOf(twoChildren, 'A3', 'MAT7-13', 'S6')).toEqual({ ...full, studentId: 'S6' });
    });

    it('only the child with a date for their group counts: a school-wide post for the other grade @FR-ACA-003.7', async () => {
      // Lectura (A4) is dated for G1 only: Zoe, even when the conversation is about Luis (G2).
      expect(await studentOf(twoChildren, 'A4', 'LEN7-1', 'S6')).toEqual(
        expect.objectContaining({ key: 'LEN7-1', courseId: 'C1', studentId: 'S5' }),
      );
      expect(await studentOf(twoChildren, 'A4', 'LEN7-1')).toEqual(expect.objectContaining({ studentId: 'S5' }));
    });

    it("ignores a conversation child that is not the parent's @BR-ACA-003.10", async () => {
      // S9 belongs to another organization and parent; S1 is another family's child.
      expect(await studentOf(twoChildren, 'A3', 'MAT7-13', 'S9')).toEqual({ ...full, studentId: 'S6' });
      expect(await studentOf(twoChildren, 'A3', 'MAT7-13', 'S1')).toEqual({ ...full, studentId: 'S6' });
    });

    it('a parent whose children do not see it gets the key only, whoever the conversation is about @FR-ACA-003.7', async () => {
      expect(await studentOf(childlessInCourse, 'A3', 'MAT7-13', 'S7')).toEqual({ key: 'MAT7-13' });
      // Ana (S1) sees Lectura, the other family's parent does not, and a given child can't change that.
      expect(await studentOf(childlessInCourse, 'A4', 'LEN7-1', 'S1')).toEqual({ key: 'LEN7-1' });
      // Another organization's assignment is never visible to a parent of org 1.
      expect(await studentOf(parent, 'A9', 'MAT7-12', 'S1')).toEqual({ key: 'MAT7-12' });
    });

    it('non-parent readers never get a studentId, even with a conversation child @BR-ACA-003.10', async () => {
      for (const reader of [teacher, admin, s1, s3]) {
        const found = await studentOf(reader, 'A3', 'MAT7-13', 'S1');
        expect(found).toEqual(full);
        expect(found).not.toHaveProperty('studentId');
      }
    });

    it('resolves a whole page in one assignment query, whatever the number of mentions', async () => {
      const { service, prisma } = build();
      const many = Array.from({ length: 10 }, (_, i) => ({
        id: `p${i}`,
        mentions: [
          { key: 'MAT7-13', assignmentId: 'A3' },
          { key: 'LEN7-1', assignmentId: 'A4' },
          { key: 'MAT7-12', assignmentId: 'A1' },
        ],
      }));
      const result = await service.forReader(twoChildren, many, { studentId: 'S5' });
      expect(prisma.calls.assignmentFindMany).toBe(1);
      expect(result.get('p9')?.map((m) => m.studentId)).toEqual(['S5', 'S5', 'S5']);
    });
  });

  it('does nothing when no message carries a mention', async () => {
    const { service, prisma } = build();
    const result = await service.forReader(teacher, [{ id: 'm3', mentions: [] }, { id: 'm4' }]);
    expect(result.get('m3')).toEqual([]);
    expect(result.get('m4')).toEqual([]);
    expect(prisma.calls.assignmentFindMany).toBe(0);
  });
});

describe('AssignmentMentionsService.mentionable (FR .8)', () => {
  const keys = (rows: { key: string }[]) => rows.map((r) => r.key);
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

  it('lists what a teacher may see: the context course first, then the rest, newest due date first', async () => {
    const { service } = build();
    // Org 1: A2 (C2, newest) outranks A4 and A1 and A3 by date; with C1 as context its three come first.
    expect(ids(await service.mentionable(teacher, {}))).toEqual(['A2', 'A4', 'A1', 'A3']);
    expect(ids(await service.mentionable(teacher, { courseId: 'C1' }))).toEqual(['A4', 'A1', 'A3', 'A2']);
    expect(ids(await service.mentionable(teacher, { courseId: 'C2' }))).toEqual(['A2', 'A4', 'A1', 'A3']);
  });

  it('returns key, title, course and due date', async () => {
    const { service } = build();
    const [first] = await service.mentionable(teacher, { courseId: 'C1', search: '#lectura' });
    expect(first).toEqual({
      id: 'A4',
      key: 'LEN7-1',
      title: 'Lectura',
      courseId: 'C1',
      courseName: 'Matemáticas 7°',
      dueDate: new Date('2026-03-20'),
    });
  });

  it('re-ranks by the context school after the context course, never widening', async () => {
    const { service } = build();
    expect(ids(await service.mentionable(teacher, { schoolId: 'SCH1' }))).toEqual(['A4', 'A1', 'A3', 'A2']);
    // The other organization's school as context: nothing of it appears, nothing else changes.
    expect(ids(await service.mentionable(teacher, { schoolId: 'SCH9', courseId: 'C9' }))).toEqual(['A2', 'A4', 'A1', 'A3']);
  });

  it('matches the key by prefix and the title anywhere, ignoring case and accents', async () => {
    const { service } = build();
    // "Guía B" (A2, another course) matches too, after the context course's.
    expect(ids(await service.mentionable(teacher, { search: '#guia', courseId: 'C1' }))).toEqual(['A1', 'A2']);
    expect(ids(await service.mentionable(teacher, { search: 'GUÍA', courseId: 'C1' }))).toEqual(['A1', 'A2']);
    expect(keys(await service.mentionable(teacher, { search: 'fraccion', courseId: 'C1' }))).toEqual(['MAT7-12']);
    expect(ids(await service.mentionable(teacher, { search: '#mat7-1', courseId: 'C1' }))).toEqual(['A1', 'A3', 'A2']);
    expect(keys(await service.mentionable(teacher, { search: 'at7' }))).toEqual([]); // key prefix, not infix
    expect(await service.mentionable(teacher, { search: '#zzz' })).toEqual([]);
  });

  it('caps the list at 8', async () => {
    const many: TestAssignment[] = Array.from({ length: 12 }, (_, i) => ({
      id: `X${i}`,
      courseId: 'C1',
      schoolId: 'SCH1',
      key: `MAT7-${100 + i}`,
      title: `Tarea ${i}`,
      date: `2026-04-${String(i + 1).padStart(2, '0')}`,
      dates: ['G1'],
    }));
    const { service } = build(many);
    const rows = await service.mentionable(teacher, { search: '#' });
    expect(rows).toHaveLength(8);
    expect(ids(rows)[0]).toBe('X11');
  });

  it('a student only sees assignments dated for their groups, ranked by their groups dates', async () => {
    const { service } = build();
    // S3 (G2): Taller 5 only (its G2 date), not Lectura or Guía (dated G1).
    expect(keys(await service.mentionable(s3, {}))).toEqual(['MAT7-13']);
    expect((await service.mentionable(s3, {}))[0].dueDate).toEqual(new Date('2026-03-25'));
    // S1 (G1): Taller 5's G1 date is the assignment's own date.
    expect(ids(await service.mentionable(s1, {}))).toEqual(['A4', 'A1', 'A3']);
  });

  it('a student outside the course gets none of its assignments', async () => {
    const { service } = build();
    expect(await service.mentionable(outsider, { search: '#mat7' })).toEqual([]);
    expect(await service.mentionable(s2, { search: '#mat7-13' })).toEqual([]);
  });

  it("a parent sees only their child's dated work, the child's courses first", async () => {
    const { service } = build();
    expect(ids(await service.mentionable(parent, { studentId: 'S1' }))).toEqual(['A4', 'A1', 'A3']);
    expect(await service.mentionable(parent, { search: 'secreta' })).toEqual([]);
  });

  it("ignores a studentId that isn't the caller's child (only re-ranks, never widens)", async () => {
    const { service } = build();
    // S2 is in another school's course C2: ranking it first would need it to be the parent's child.
    expect(ids(await service.mentionable(parent, { studentId: 'S2' }))).toEqual(['A4', 'A1', 'A3']);
    expect(ids(await service.mentionable(teacher, { studentId: 'S2' }))).toEqual(['A2', 'A4', 'A1', 'A3']);
    expect(ids(await service.mentionable(teacher, { studentId: 'S1' }))).toEqual(['A4', 'A1', 'A3', 'A2']);
    // Another organization's student is ignored for staff.
    expect(ids(await service.mentionable(teacher, { studentId: 'S9' }))).toEqual(['A2', 'A4', 'A1', 'A3']);
    // A student can't use someone else's child as context.
    expect(ids(await service.mentionable(s3, { studentId: 'S1' }))).toEqual(['A3']);
  });

  it('a teacher of another organization gets none of ours, whatever the school or course asked for', async () => {
    const { service } = build();
    const rows = await service.mentionable(otherOrgTeacher, { schoolId: 'SCH1', courseId: 'C1', search: '#mat7' });
    expect(keys(rows)).toEqual(['MAT7-12']);
    expect(ids(rows)).toEqual(['A9']);
    expect(ids(await service.mentionable(otherOrgTeacher, { search: 'taller', courseId: 'C1' }))).toEqual([]);
  });

  it('gives nothing, without querying, to those who cannot view assignments', async () => {
    const { service, prisma } = build();
    expect(await service.mentionable(officeStaff, { search: '#' })).toEqual([]);
    expect(await service.mentionable(undefined, {})).toEqual([]);
    expect(prisma.calls.assignmentFindMany).toBe(0);
  });
});
