import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
// The `@/shared` barrel also exports Angular code; the service needs only the course appearance helpers.
jest.mock('@/shared', () => jest.requireActual('../../../../../libs/shared/src/lib/course-appearance'));

import { resolveCourseColor } from '@/shared';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateCourseInput } from './dto/create-course.input';
import { UpdateCourseInput } from './dto/update-course.input';
import {
  COURSE_DENIED,
  CoursesService,
  STUDY_PLAN_NOT_FOUND,
  SUBJECT_NOT_FOUND,
  TEACHER_NOT_FOUND,
} from './courses.service';

/**
 * Course reads and writes are limited to the caller's organization. Runs the real service against
 * an in-memory stand-in for the Prisma queries it makes.
 */

type Row = Record<string, unknown>;

// Org 1: school SC1, plan P1, subject SB1, teacher T1, group G1, course C1.
// Org 2: school SC2, plan P2, subject SB2, teacher T2, group G2, course C2.
const fixture = () => ({
  school: [
    { id: 'SC1', organizationId: 'org-1' },
    { id: 'SC1b', organizationId: 'org-1' },
    { id: 'SC2', organizationId: 'org-2' },
  ],
  studyPlan: [
    { id: 'P1', schoolId: 'SC1', name: 'Primero', shortName: '1A' },
    { id: 'P1b', schoolId: 'SC1b', name: 'Segundo', shortName: '2A' },
    { id: 'P2', schoolId: 'SC2', name: 'Otro', shortName: 'O' },
  ],
  subject: [
    { id: 'SB1', organizationId: 'org-1', name: 'Matemáticas', code: 'MAT' },
    { id: 'SB2', organizationId: 'org-2', name: 'Historia', code: 'HIS' },
  ],
  teacher: [
    { id: 'T1', organizationId: 'org-1' },
    { id: 'T2', organizationId: 'org-2' },
  ],
  classGroup: [
    { id: 'G1', organizationId: 'org-1', studyPlanId: 'P1' },
    { id: 'G2', organizationId: 'org-2', studyPlanId: 'P2' },
  ],
  course: [
    {
      id: 'C1',
      organizationId: 'org-1',
      schoolId: 'SC1',
      subjectId: 'SB1',
      studyPlanId: 'P1',
      teacherId: 'T1',
      name: 'Mate 1',
    },
    {
      id: 'C1c',
      organizationId: 'org-1',
      schoolId: 'SC1',
      subjectId: 'SB1',
      studyPlanId: 'P1',
      teacherId: 'T1',
      name: 'Mate 2',
      color: 'TEAL',
    },
    {
      id: 'C2',
      organizationId: 'org-2',
      schoolId: 'SC2',
      subjectId: 'SB2',
      studyPlanId: 'P2',
      teacherId: 'T2',
      name: 'Historia 2',
    },
  ] as Row[],
  student: [] as Row[],
  courseEnrollment: [] as Row[],
  quizAttempt: [] as Row[],
});

/** Matches the subset of Prisma `where` the service uses: equality, `OR` (ignored), `school.organizationId`. */
function matches(db: ReturnType<typeof fixture>, row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (value === undefined || key === 'OR') return true;
    if (key === 'school') {
      const school = db.school.find((s) => s.id === row['schoolId']);
      return !!school && matches(db, school, value as Row);
    }
    if (typeof value === 'object' && value !== null) return true; // relation filters not used in these tests
    return row[key] === value;
  });
}

function prismaStub(db: ReturnType<typeof fixture>) {
  const model = (name: keyof ReturnType<typeof fixture>) => {
    const rows = () => db[name] as Row[];
    return {
      findFirst: jest.fn(async ({ where, include }: { where: Row; include?: Row }) => {
        const row = rows().find((r) => matches(db, r, where));
        if (!row) return null;
        return include?.['school'] ? { ...row, school: db.school.find((s) => s.id === row['schoolId']) } : { ...row };
      }),
      findUnique: jest.fn(async ({ where }: { where: Row }) => rows().find((r) => r['id'] === where['id']) ?? null),
      findMany: jest.fn(async ({ where, include }: { where?: Row; include?: Row } = {}) =>
        rows()
          .filter((r) => matches(db, r, where))
          .map((r) => (include?.['_count'] ? { ...r, _count: { enrollments: 0 } } : r)),
      ),
      count: jest.fn(async ({ where }: { where?: Row } = {}) => rows().filter((r) => matches(db, r, where)).length),
      create: jest.fn(async ({ data }: { data: Row }) => {
        const row = { id: `new-${rows().length}`, ...data };
        rows().push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const row = rows().find((r) => r['id'] === where['id']);
        if (!row) throw new Error('not found');
        Object.assign(row, data);
        return row;
      }),
      delete: jest.fn(async ({ where }: { where: Row }) => {
        const index = rows().findIndex((r) => r['id'] === where['id']);
        return rows().splice(index, 1)[0];
      }),
      createMany: jest.fn(async ({ data }: { data: Row[] }) => {
        data.forEach((d, i) => rows().push({ id: `new-${rows().length + i}`, ...d }));
        return { count: data.length };
      }),
      deleteMany: jest.fn(async ({ where }: { where?: Row } = {}) => {
        const keep = rows().filter((r) => !matches(db, r, where));
        const count = rows().length - keep.length;
        rows().splice(0, rows().length, ...keep);
        return { count };
      }),
    };
  };
  const stub = {
    school: model('school'),
    course: model('course'),
    subject: model('subject'),
    studyPlan: model('studyPlan'),
    teacher: model('teacher'),
    classGroup: model('classGroup'),
    student: model('student'),
    courseEnrollment: model('courseEnrollment'),
    quizAttempt: model('quizAttempt'),
    // Both forms: an array of queries, or an interactive callback that gets the same client.
    $transaction: jest.fn((arg: Promise<unknown>[] | ((tx: unknown) => Promise<unknown>)) =>
      typeof arg === 'function' ? arg(stub) : Promise.all(arg),
    ),
  };
  return stub;
}

const ADMIN_1 = { userId: 'u-admin1', organizationId: 'org-1', role: 'ORG_ADMIN' };

function setup(user: Row | undefined = ADMIN_1) {
  const db = fixture();
  const prisma = prismaStub(db);
  const service = new CoursesService(prisma as never, { user } as never);
  return { db, prisma, service };
}

/** A create body that tries to place the course in org 2; the service must ignore that. */
const createInput = (overrides: Row = {}) =>
  ({
    name: '',
    code: 'NEW',
    shortName: '',
    organizationId: 'org-2',
    schoolId: 'SC2',
    subjectId: 'SB1',
    studyPlanId: 'P1',
    ...overrides,
  }) as never;

describe('CoursesService organization scope', () => {
  it('refuses a caller without an organization', async () => {
    const { service } = setup({ userId: 'u-x', organizationId: null, role: 'STUDENT' });
    await expect(service.findAll({} as never)).rejects.toThrow(new ForbiddenException(COURSE_DENIED));
  });

  describe('reads', () => {
    it('returns a course of the caller organization without its grades', async () => {
      const { service, prisma } = setup();
      await expect(service.findOne('C1')).resolves.toMatchObject({ id: 'C1' });
      const include = prisma.course.findFirst.mock.calls[0][0].include;
      expect(include).not.toHaveProperty('grades');
    });

    it('refuses a course of another organization', async () => {
      const { service } = setup();
      await expect(service.findOne('C2')).rejects.toThrow(new ForbiddenException(COURSE_DENIED));
    });

    it('lists and counts only the caller organization courses', async () => {
      const { service } = setup();
      const all = await service.findAll({ page: 1, pageSize: 10 } as never);
      expect(all.data.map((c: Row) => c['id'])).toEqual(['C1', 'C1c']);
      await expect(service.count({} as never)).resolves.toBe(2);
    });

    it("refuses another organization's school id with 403 (BR-ACA-001.4)", async () => {
      const { service } = setup();
      await expect(service.findAll({ page: 1, pageSize: 10, schoolId: 'SC2' } as never)).rejects.toThrow(
        'La escuela no pertenece a tu organización',
      );
      await expect(service.count({ schoolId: 'SC2' } as never)).rejects.toThrow(
        'La escuela no pertenece a tu organización',
      );
    });

    it('returns nothing for a school, subject, study plan or group of another organization', async () => {
      const { service } = setup();
      await expect(service.findManyBySchoolId('SC2')).resolves.toEqual([]);
      await expect(service.findManyBySubjectId('SB2')).resolves.toEqual([]);
      await expect(service.findManyByStudyPlanId('P2')).resolves.toEqual([]);
      await expect(service.findManyByGroupId('G2')).resolves.toEqual([]);
      await expect(service.findManyByGroupId('G1')).resolves.toHaveLength(2);
    });

    it('does not include grades when listing a group courses', async () => {
      const { service, prisma } = setup();
      await service.findManyByGroupId('G1');
      expect(prisma.course.findMany.mock.calls[0][0].include).not.toHaveProperty('grades');
    });
  });

  describe('writes', () => {
    it('refuses to update or delete a course of another organization', async () => {
      const { service, db } = setup();
      await expect(service.update('C2', { id: 'C2', name: 'Hacked' })).rejects.toThrow(
        new ForbiddenException(COURSE_DENIED),
      );
      await expect(service.remove('C2')).rejects.toThrow(new ForbiddenException(COURSE_DENIED));
      expect(db.course.find((c) => c['id'] === 'C2')).toMatchObject({ name: 'Historia 2' });
    });

    it('never moves a course to another organization or school through the body', async () => {
      const { service, db } = setup();
      await service.update('C1', { id: 'C1', name: 'Mate', organizationId: 'org-2', schoolId: 'SC2' });
      expect(db.course.find((c) => c['id'] === 'C1')).toMatchObject({
        name: 'Mate',
        organizationId: 'org-1',
        schoolId: 'SC1',
      });
    });

    it('takes the school from a new study plan of the same organization', async () => {
      const { service, db } = setup();
      await service.update('C1', { id: 'C1', studyPlanId: 'P1b' });
      expect(db.course.find((c) => c['id'] === 'C1')).toMatchObject({ studyPlanId: 'P1b', schoolId: 'SC1b' });
    });

    it('refuses a study plan, subject or teacher of another organization on update', async () => {
      const { service } = setup();
      await expect(service.update('C1', { id: 'C1', studyPlanId: 'P2' })).rejects.toThrow(
        new ConflictException(STUDY_PLAN_NOT_FOUND),
      );
      await expect(service.update('C1', { id: 'C1', subjectId: 'SB2' })).rejects.toThrow(
        new BadRequestException(SUBJECT_NOT_FOUND),
      );
      await expect(service.update('C1', { id: 'C1', teacherId: 'T2' })).rejects.toThrow(
        new BadRequestException(TEACHER_NOT_FOUND),
      );
    });

    it('deletes a course of the caller organization', async () => {
      const { service, db } = setup();
      await service.remove('C1');
      expect(db.course.map((c) => c['id'])).toEqual(['C1c', 'C2']);
    });

    it('refuses a study plan, subject or teacher of another organization on create', async () => {
      const { service, db } = setup();
      await expect(service.create(createInput({ studyPlanId: 'P2' }))).rejects.toThrow(
        new ConflictException(STUDY_PLAN_NOT_FOUND),
      );
      await expect(service.create(createInput({ subjectId: 'SB2' }))).rejects.toThrow(
        new BadRequestException(SUBJECT_NOT_FOUND),
      );
      await expect(service.create(createInput({ teacherId: 'T2' }))).rejects.toThrow(
        new BadRequestException(TEACHER_NOT_FOUND),
      );
      expect(db.course).toHaveLength(3);
    });

    it('creates the course in the study plan organization and school, ignoring the body', async () => {
      const { service, db } = setup();
      await service.create(createInput());
      expect(db.course[3]).toMatchObject({ organizationId: 'org-1', schoolId: 'SC1', studyPlanId: 'P1' });
    });
  });

  // The rules themselves are covered in course-roster.spec.ts; these prove the writes trigger them.
  describe('roster (ACA-001 BR .15)', () => {
    it("enrolls the study plan's students in a new course", async () => {
      const { service, db } = setup();
      db.student.push({ id: 'ST1', organizationId: 'org-1', classGroupId: 'G1' });

      await service.create(createInput());

      expect(db.courseEnrollment).toEqual([
        expect.objectContaining({ courseId: db.course[3]['id'], studentId: 'ST1', source: 'PLAN' }),
      ]);
    });

    it('replaces PLAN enrollments and keeps MANUAL ones when the study plan changes', async () => {
      const { service, db } = setup();
      db.student.push({ id: 'ST1', organizationId: 'org-1', classGroupId: 'G1' });
      db.courseEnrollment.push(
        { id: 'e1', courseId: 'C1', studentId: 'OLD', source: 'PLAN', excluded: true },
        { id: 'e2', courseId: 'C1', studentId: 'M', source: 'MANUAL', excluded: false },
      );

      await service.update('C1', { id: 'C1', studyPlanId: 'P1b' });

      expect(db.courseEnrollment.map((e) => `${e['studentId']}:${e['source']}`).sort()).toEqual([
        'M:MANUAL',
        'ST1:PLAN',
      ]);
    });

    it('leaves the roster alone when the study plan does not change', async () => {
      const { service, db, prisma } = setup();
      db.courseEnrollment.push({ id: 'e1', courseId: 'C1', studentId: 'S1', source: 'PLAN', excluded: true });

      await service.update('C1', { id: 'C1', name: 'Mate', studyPlanId: 'P1' });

      expect(prisma.courseEnrollment.deleteMany).not.toHaveBeenCalled();
      expect(db.courseEnrollment).toHaveLength(1);
    });
  });
});

describe('Course list scope by role', () => {
  const query = { page: 1, pageSize: 10 } as never;
  const listWhere = (prisma: ReturnType<typeof setup>['prisma']) => prisma.course.findMany.mock.calls[0][0].where;
  const countWhere = (prisma: ReturnType<typeof setup>['prisma']) => prisma.course.count.mock.calls[0][0].where;

  it("lists and counts only the courses of the parent's linked children", async () => {
    const { service, prisma } = setup({ userId: 'u-parent', organizationId: 'org-1', role: 'PARENT' });
    await service.findAll(query);
    await service.count({} as never);
    const scope = { enrollments: { some: { excluded: false, student: { parents: { some: { userId: 'u-parent' } } } } } };
    expect(listWhere(prisma)).toMatchObject({ organizationId: 'org-1', ...scope });
    expect(countWhere(prisma)).toMatchObject({ organizationId: 'org-1', ...scope });
  });

  it('keeps the parent scope when filtering by study plan', async () => {
    const { service, prisma } = setup({ userId: 'u-parent', organizationId: 'org-1', role: 'PARENT' });
    await service.findAll({ ...(query as object), studyPlanId: 'P1' } as never);
    expect(listWhere(prisma)).toMatchObject({ AND: [{ studyPlanId: 'P1' }], enrollments: expect.anything() });
  });

  it('returns an empty list for a parent without linked children', async () => {
    const { service, prisma } = setup({ userId: 'u-parent', organizationId: 'org-1', role: 'PARENT' });
    // The stub ignores relation filters, so emulate the database: nothing matches the parent's scope.
    prisma.course.findMany.mockResolvedValueOnce([]);
    prisma.course.count.mockResolvedValueOnce(0);
    const res = await service.findAll(query);
    expect(res.data).toEqual([]);
    expect(res.meta.total).toBe(0);
    expect(listWhere(prisma).enrollments.some.student).toEqual({ parents: { some: { userId: 'u-parent' } } });
  });

  it('keeps the student, teacher and admin scopes', async () => {
    const student = setup({ userId: 'u-s', organizationId: 'org-1', role: 'STUDENT' });
    await student.service.findAll(query);
    expect(listWhere(student.prisma).enrollments.some.student).toEqual({ userId: 'u-s' });

    const teacher = setup({ userId: 'u-t', organizationId: 'org-1', role: 'TEACHER' });
    await teacher.service.findAll(query);
    expect(listWhere(teacher.prisma).teacher).toEqual({ user: { id: 'u-t' } });
    expect(listWhere(teacher.prisma)).not.toHaveProperty('enrollments');

    const admin = setup();
    await admin.service.findAll(query);
    expect(listWhere(admin.prisma)).not.toHaveProperty('enrollments');
    expect(listWhere(admin.prisma)).not.toHaveProperty('teacher');
  });
});

describe('Course list filters (ACA-002 S01)', () => {
  const base = { page: 1, pageSize: 10 };
  const listWhere = (prisma: ReturnType<typeof setup>['prisma']) => prisma.course.findMany.mock.calls[0][0].where;
  const countWhere = (prisma: ReturnType<typeof setup>['prisma']) => prisma.course.count.mock.calls[0][0].where;

  it.each([
    ['studyPlanId', { studyPlanId: 'P1' }, { studyPlanId: 'P1' }],
    ['degreeId', { degreeId: 'D1' }, { studyPlan: { degreeId: 'D1' } }],
    ['subjectId', { subjectId: 'SB1' }, { subjectId: 'SB1' }],
    ['teacherId', { teacherId: 'T1' }, { teacherId: 'T1' }],
  ])('filters by %s in the list and the count', async (_name, query, clause) => {
    const { service, prisma } = setup();
    await service.findAll({ ...base, ...query } as never);
    await service.count(query as never);
    expect(listWhere(prisma)).toMatchObject({ organizationId: 'org-1', AND: [clause] });
    expect(countWhere(prisma)).toMatchObject({ organizationId: 'org-1', AND: [clause] });
  });

  it('combines the filters with AND', async () => {
    const { service, prisma } = setup();
    await service.findAll({ ...base, degreeId: 'D1', subjectId: 'SB1', teacherId: 'T1' } as never);
    expect(listWhere(prisma).AND).toEqual([
      { studyPlan: { degreeId: 'D1' } },
      { subjectId: 'SB1' },
      { teacherId: 'T1' },
    ]);
  });

  it("lists the courses without a teacher for teacherId 'none' (BR .5)", async () => {
    const { service, prisma } = setup();
    await service.findAll({ ...base, teacherId: 'none' } as never);
    expect(listWhere(prisma).AND).toEqual([{ teacherId: null }]);
  });

  it('adds no filters when none is given', async () => {
    const { service, prisma } = setup();
    await service.findAll(base as never);
    expect(listWhere(prisma)).not.toHaveProperty('AND');
  });

  it("does not let a teacher widen their scope with a colleague's id (BR .2)", async () => {
    const { service, prisma } = setup({ userId: 'u-t', organizationId: 'org-1', role: 'TEACHER' });
    await service.findAll({ ...base, teacherId: 'T-colleague' } as never);
    // Both apply: the colleague's courses AND the caller's own, which no course satisfies.
    expect(listWhere(prisma)).toMatchObject({
      teacher: { user: { id: 'u-t' } },
      AND: [{ teacherId: 'T-colleague' }],
    });
  });

  it("keeps the organization in the where, so another organization's subject matches nothing (BR .3)", async () => {
    const { service, prisma } = setup();
    const res = await service.findAll({ ...base, subjectId: 'SB2' } as never);
    expect(listWhere(prisma)).toMatchObject({ organizationId: 'org-1', AND: [{ subjectId: 'SB2' }] });
    // Emulates the database: C2 is the only SB2 course and it is in org 2.
    expect(res.data.map((c: Row) => c['organizationId'])).not.toContain('org-2');
  });
});

describe('Course chips with counts (ACA-002 S02)', () => {
  const base = { page: 1, pageSize: 10 };
  const listWhere = (prisma: ReturnType<typeof setup>['prisma']) => prisma.course.findMany.mock.calls[0][0].where;
  const noEnrollments = { enrollments: { none: { excluded: false } } };

  it('filters by area, trimmed and case-insensitive (BR .7)', async () => {
    const { service, prisma } = setup();
    await service.findAll({ ...base, area: '  ciencias ' } as never);
    expect(listWhere(prisma).AND).toEqual([{ subject: { area: { equals: 'ciencias', mode: 'insensitive' } } }]);
  });

  it("lists subjects without an area for '__other__' (BR .7)", async () => {
    const { service, prisma } = setup();
    await service.findAll({ ...base, area: '__other__' } as never);
    expect(listWhere(prisma).AND).toEqual([{ subject: { OR: [{ area: null }, { area: '' }] } }]);
  });

  it.each([
    ['no-teacher', { teacherId: null }],
    ['no-students', noEnrollments],
    ['no-schedule', { weeklySchedules: { none: {} } }],
  ])('filters by needs=%s (BR .5, .8, .9)', async (needs, clause) => {
    const { service, prisma } = setup();
    await service.findAll({ ...base, needs } as never);
    expect(listWhere(prisma).AND).toEqual([clause]);
  });

  it('counts only active enrollments as studentCount and sorts by the students column (BR .8)', async () => {
    const { service, prisma } = setup();
    prisma.course.findMany.mockResolvedValueOnce([{ id: 'C1', _count: { enrollments: 3 } }]);
    const res = await service.findAll({ ...base, orderBy: 'students', orderDirection: 'desc' } as never);
    const args = prisma.course.findMany.mock.calls[0][0];
    expect(args.include._count).toEqual({ select: { enrollments: { where: { excluded: false } } } });
    expect(args.orderBy[0]).toEqual({ enrollments: { _count: 'desc' } });
    expect(res.data[0]).toMatchObject({ id: 'C1', studentCount: 3 });
    expect(res.data[0]).not.toHaveProperty('_count');
  });

  describe('facets', () => {
    const areaWhere = (prisma: ReturnType<typeof setup>['prisma']) => prisma.course.findMany.mock.calls[0][0].where;
    const needWhere = (prisma: ReturnType<typeof setup>['prisma'], i: number) =>
      prisma.course.count.mock.calls[i][0].where;

    it('groups the areas trimmed and case-insensitive, Otras last, and counts the needs', async () => {
      const { service, prisma } = setup();
      prisma.course.findMany.mockResolvedValueOnce(
        [' Lenguas', 'Ciencias', null, 'ciencias ', '  ', 'Lenguas'].map((area) => ({ subject: { area } })),
      );
      prisma.course.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1).mockResolvedValueOnce(4);
      expect(await service.facets(base as never)).toEqual({
        areas: [
          { key: 'ciencias', label: 'Ciencias', count: 2 },
          { key: 'lenguas', label: 'Lenguas', count: 2 },
          { key: '__other__', label: 'Otras', count: 2 },
        ],
        needs: { noTeacher: 2, noStudents: 1, noSchedule: 4 },
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('ignores its own group but honours the other filters and the search (BR .10)', async () => {
      const { service, prisma } = setup();
      prisma.course.findMany.mockResolvedValueOnce([]);
      const query = { ...base, search: 'mate', degreeId: 'D1', area: 'Ciencias', needs: 'no-students' } as never;
      await service.facets(query);
      expect(areaWhere(prisma).AND).toEqual([{ studyPlan: { degreeId: 'D1' } }, noEnrollments]);
      expect(areaWhere(prisma).OR[0]).toEqual({ name: { contains: 'mate', mode: 'insensitive' } });
      const noTeacher = needWhere(prisma, 0).AND;
      expect(noTeacher[0].AND).toEqual([
        { studyPlan: { degreeId: 'D1' } },
        { subject: { area: { equals: 'Ciencias', mode: 'insensitive' } } },
      ]);
      expect(noTeacher[1]).toEqual({ teacherId: null });
      expect(needWhere(prisma, 1).AND[1]).toEqual(noEnrollments);
      expect(needWhere(prisma, 2).AND[1]).toEqual({ weeklySchedules: { none: {} } });
    });

    it("counts only a teacher's own courses (BR .10)", async () => {
      const { service, prisma } = setup({ userId: 'u-t', organizationId: 'org-1', role: 'TEACHER' });
      prisma.course.findMany.mockResolvedValueOnce([]);
      await service.facets(base as never);
      expect(areaWhere(prisma)).toMatchObject({ organizationId: 'org-1', teacher: { user: { id: 'u-t' } } });
      for (const i of [0, 1, 2]) {
        expect(needWhere(prisma, i).AND[0]).toMatchObject({ teacher: { user: { id: 'u-t' } } });
      }
    });

    it("refuses a school of another organization (403)", async () => {
      const { service } = setup();
      await expect(service.facets({ ...base, schoolId: 'SC2' } as never)).rejects.toThrow(ForbiddenException);
    });
  });
});

describe('Course lookups by school, subject, plan and group scope by role', () => {
  type Service = ReturnType<typeof setup>['service'];
  const lookups: [string, (s: Service) => Promise<unknown>][] = [
    ['school', (s) => s.findManyBySchoolId('SC1')],
    ['subject', (s) => s.findManyBySubjectId('SB1')],
    ['study plan', (s) => s.findManyByStudyPlanId('P1')],
    ['group', (s) => s.findManyByGroupId('G1')],
  ];
  const whereOf = (prisma: ReturnType<typeof setup>['prisma']) => prisma.course.findMany.mock.calls[0][0].where;

  it.each(lookups)("a parent's %s lookup returns only their children's courses", async (_name, run) => {
    const { service, prisma } = setup({ userId: 'u-parent', organizationId: 'org-1', role: 'PARENT' });
    await run(service);
    expect(whereOf(prisma).enrollments.some.student).toEqual({ parents: { some: { userId: 'u-parent' } } });
    expect(whereOf(prisma).organizationId).toBe('org-1');
  });

  it.each(lookups)('a student %s lookup returns only their enrolled courses', async (_name, run) => {
    const { service, prisma } = setup({ userId: 'u-s', organizationId: 'org-1', role: 'STUDENT' });
    await run(service);
    expect(whereOf(prisma).enrollments.some.student).toEqual({ userId: 'u-s' });
  });

  it.each(lookups)('teacher and admin %s lookups are not narrowed by enrollment', async (_name, run) => {
    for (const user of [{ userId: 'u-t', organizationId: 'org-1', role: 'TEACHER' }, ADMIN_1]) {
      const { service, prisma } = setup(user);
      await run(service);
      expect(whereOf(prisma)).not.toHaveProperty('enrollments');
      expect(whereOf(prisma)).not.toHaveProperty('teacher');
    }
  });
});

describe('Course color (ACA-001 BR .11)', () => {
  it('returns the chosen color, or a derived one flagged as default', async () => {
    const { service } = setup();
    await expect(service.findOne('C1c')).resolves.toMatchObject({ color: 'TEAL', colorIsDefault: false });
    await expect(service.findOne('C1')).resolves.toMatchObject({
      color: resolveCourseColor('C1', null),
      colorIsDefault: true,
    });
    const list = await service.findAll({ page: 1, pageSize: 10 } as never);
    expect(list.data.every((c: Row) => typeof c['color'] === 'string')).toBe(true);
  });

  it('saves a color and clears it with null', async () => {
    const { service, db } = setup();
    await service.update('C1', { id: 'C1', color: 'ROSE' });
    expect(db.course.find((c) => c['id'] === 'C1')).toMatchObject({ color: 'ROSE' });
    await service.update('C1', { id: 'C1', color: null });
    expect(db.course.find((c) => c['id'] === 'C1')?.['color']).toBeNull();
  });

  it('rejects any other color value (400)', async () => {
    const bad = await validate(plainToInstance(UpdateCourseInput, { id: 'C1', color: 'PURPLE' }));
    expect(bad.map((e) => e.property)).toEqual(['color']);
    const lower = await validate(plainToInstance(CreateCourseInput, { color: 'indigo' }));
    expect(lower.map((e) => e.property)).toEqual(['color']);
    await expect(validate(plainToInstance(UpdateCourseInput, { id: 'C1', color: 'INDIGO' }))).resolves.toEqual([]);
    await expect(validate(plainToInstance(UpdateCourseInput, { id: 'C1', color: null }))).resolves.toEqual([]);
    await expect(validate(plainToInstance(UpdateCourseInput, { id: 'C1', name: 'x' }))).resolves.toEqual([]);
  });
});
